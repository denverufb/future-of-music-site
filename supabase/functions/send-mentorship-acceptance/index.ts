// Server-only: never expose RESEND_API_KEY or the Supabase service role key.
import { createClient } from "npm:@supabase/supabase-js@2.118.0";

const allowedOrigin = "https://fomusic.org";
const cors = {
  "Access-Control-Allow-Origin": allowedOrigin,
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
  Vary: "Origin",
};
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), {
  status, headers: { ...cors, "Content-Type": "application/json" },
});
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

Deno.serve(async (request) => {
  if (request.headers.get("origin") && request.headers.get("origin") !== allowedOrigin) return reply(403, { error: "Origin not allowed." });
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (request.method !== "POST") return reply(405, { error: "POST required." });

  try {
    const authorization = request.headers.get("authorization") || "";
    if (!authorization.startsWith("Bearer ")) return reply(401, { error: "Sign in first." });
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: identity, error: authError } = await admin.auth.getUser(authorization.slice(7));
    if (authError || !identity.user) return reply(401, { error: "Sign in again." });
    const { data: actor, error: actorError } = await admin.from("mentorship_profiles").select("role,active").eq("user_id", identity.user.id).maybeSingle();
    if (actorError || actor?.role !== "admin" || !actor.active) return reply(403, { error: "Only a mentorship administrator can send acceptance emails." });
    const apiKey = Deno.env.get("RESEND_API_KEY");
    if (!apiKey) return reply(503, { error: "Acceptance email is not configured yet. No email was sent and the application was not accepted." });

    const raw = await request.text();
    if (raw.length > 1000) return reply(400, { error: "Request is too large." });
    const body = JSON.parse(raw) as { application_id?: unknown };
    const applicationId = String(body.application_id || "");
    if (!uuidPattern.test(applicationId)) return reply(400, { error: "Choose a valid application." });
    const { data: application, error: findError } = await admin.from("mentorship_applications")
      .select("id,full_name,student_email,status").eq("id", applicationId).maybeSingle();
    if (findError || !application) return reply(404, { error: "Application not found." });

    // A unique application ID makes concurrent or repeated clicks safe.
    // Only a confirmed provider rejection can be retried automatically.
    const { error: claimError } = await admin.from("mentorship_acceptance_emails").insert({ application_id: applicationId, status: "pending" });
    if (claimError) {
      if (claimError.code !== "23505") return reply(503, { error: "Email tracking is not configured. No email was sent." });
      const { data: previous } = await admin.from("mentorship_acceptance_emails").select("status").eq("application_id", applicationId).maybeSingle();
      if (previous?.status === "sent") {
        if (application.status !== "invited") {
          const { error: recoverError } = await admin.from("mentorship_applications").update({ status: "accepted" }).eq("id", applicationId);
          if (recoverError) return reply(500, { error: "The email was previously submitted, but the application status could not be updated." });
        }
        return reply(200, { ok: true, message: "Application accepted. An acceptance email was already submitted; no duplicate was sent." });
      }
      if (previous?.status !== "failed") return reply(409, { error: "An earlier email attempt is pending or needs review. Check Resend before trying again." });
      const { data: reclaimed, error: reclaimError } = await admin.from("mentorship_acceptance_emails")
        .update({ status: "pending", updated_at: new Date().toISOString() }).eq("application_id", applicationId).eq("status", "failed").select("application_id").maybeSingle();
      if (reclaimError || !reclaimed) return reply(409, { error: "Another email attempt is already in progress." });
    }

    let response: Response;
    try {
      response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", "Idempotency-Key": `mentorship-acceptance/${applicationId}` },
        body: JSON.stringify({
          from: "Future of Music <info@fomusic.org>",
          to: [application.student_email],
          reply_to: "info@fomusic.org",
          subject: "You’ve been accepted to Future of Music Mentorship",
          text: `Hello ${application.full_name},\n\nCongratulations! You’ve been accepted into the Future of Music Mentorship Program.\n\nYour mentor will reach out within the next one to two weeks. Please keep an eye on your email and text messages so you don’t miss their message.\n\nIf you have any questions, reply to this email or contact info@fomusic.org.\n\nWe’re looking forward to meeting you!\n\nFuture of Music`,
        }),
      });
    } catch {
      await admin.from("mentorship_acceptance_emails").update({ status: "uncertain", updated_at: new Date().toISOString() }).eq("application_id", applicationId);
      return reply(502, { error: "We could not confirm whether the email was sent. Check Resend before trying again." });
    }

    if (!response.ok) {
      const definitelyRejected = response.status >= 400 && response.status < 500 && response.status !== 408 && response.status !== 409;
      await admin.from("mentorship_acceptance_emails").update({ status: definitelyRejected ? "failed" : "uncertain", updated_at: new Date().toISOString() }).eq("application_id", applicationId);
      return reply(502, { error: definitelyRejected ? "The email provider rejected the message. Check its settings; the application was not accepted." : "We could not confirm whether the email was sent. Check Resend before trying again." });
    }
    const provider = await response.json().catch(() => ({})) as { id?: unknown };
    const { error: logError } = await admin.from("mentorship_acceptance_emails").update({
      status: "sent", provider_message_id: typeof provider.id === "string" ? provider.id : null, updated_at: new Date().toISOString(),
    }).eq("application_id", applicationId);
    if (logError) return reply(500, { error: "The provider accepted the email, but its tracking record could not be saved. Check Resend before trying again." });
    const { error: updateError } = application.status === "invited" ? { error: null }
      : await admin.from("mentorship_applications").update({ status: "accepted" }).eq("id", applicationId);
    if (updateError) return reply(500, { error: "The email was accepted by the provider, but the application status could not be updated. Check Resend and update the status before trying again." });
    return reply(200, { ok: true, message: "Application accepted and email submitted to the email provider." });
  } catch {
    return reply(500, { error: "The request could not be completed. Check the application and email history before trying again." });
  }
});
