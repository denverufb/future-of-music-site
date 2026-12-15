import {createClient,type SupabaseClient} from '@supabase/supabase-js';
import {projectUrl} from '../grant-tracker/client';
let client:SupabaseClient|undefined;
export function getPartnerClient(){if(typeof window==='undefined')throw Error('Sign-in requires a browser.');return client??=createClient(projectUrl,'sb_publishable_7faanD-Y_384Flwtj81gcg_zvHAUdpQ',{auth:{storage:window.sessionStorage,storageKey:'fom-partner-session',persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});}
