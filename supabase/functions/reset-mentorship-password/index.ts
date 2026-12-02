// Server-only: the service-role key must never be sent to the browser.
import { createClient } from "npm:@supabase/supabase-js@2.118.0";
const origin = "https://fomusic.org";
const cors = { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info", "Access-Control-Allow-Methods": "POST, OPTIONS", "Cache-Control": "no-store", Vary: "Origin" };
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

Deno.serve(async (request) => {
  if (request.headers.get("origin") && request.headers.get("origin") !== origin) return reply(403, { error: "Origin not allowed." });
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (request.method !== "POST") return reply(405, { error: "POST required." });
  try {
    const authorization = request.headers.get("authorization") || "";
    if (!authorization.startsWith("Bearer ")) return reply(401, { error: "Sign in first." });
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: identity, error: authError } = await admin.auth.getUser(authorization.slice(7));
    if (authError || !identity.user) return reply(401, { error: "Sign in again." });
    const { data: actor, error: actorError } = await admin.from("mentorship_profiles").select("role,active").eq("user_id", identity.user.id).maybeSingle();
    if (actorError || actor?.role !== "admin" || !actor.active) return reply(403, { error: "Only a mentorship administrator can create reset links." });
    const raw = await request.text();
    if (raw.length > 2000) return reply(400, { error: "Request is too large." });
    const body = JSON.parse(raw) as { student_id?: unknown };
    const studentId = String(body.student_id || "");
    if (!uuidPattern.test(studentId)) return reply(400, { error: "Choose a mentee with a portal account." });
    const { data: student, error: studentError } = await admin.from("mentorship_students").select("account_id,active").eq("id", studentId).maybeSingle();
    if (studentError || !student?.active || !student.account_id) return reply(404, { error: "This active mentee does not have a linked account." });
    const [{ data: profile, error: profileIssue }, { data: financial, error: financialIssue }, { data: staff, error: staffIssue }] = await Promise.all([
      admin.from("mentorship_profiles").select("user_id,email,role,active").eq("user_id", student.account_id).maybeSingle(),
      admin.from("grant_members").select("user_id").eq("user_id", student.account_id).maybeSingle(),
      admin.from("program_members").select("user_id").eq("user_id", student.account_id).maybeSingle(),
    ]);
    if (profileIssue || financialIssue || staffIssue) return reply(500, { error: "Could not safely verify this account." });
    if (!profile?.active || profile.role !== "mentee" || financial || staff) return reply(403, { error: "This account cannot be reset through mentee access. Contact the account owner." });
    const { data: account, error: accountIssue } = await admin.auth.admin.getUserById(student.account_id);
    if (accountIssue || !account.user?.email || account.user.email.toLowerCase() !== profile.email.toLowerCase()) return reply(409, { error: "The mentee account details do not match. Check the account before retrying." });
    const { data: link, error: linkIssue } = await admin.auth.admin.generateLink({ type: "recovery", email: account.user.email, options: { redirectTo: origin + "/mentorship/" } });
    if (linkIssue || !link.properties?.action_link || link.user?.id !== student.account_id) return reply(500, { error: "Could not create a reset link. Please check the account and try again." });
    return reply(200, { reset_url: link.properties.action_link });
  } catch {
    return reply(500, { error: "The reset link could not be created." });
  }
});
