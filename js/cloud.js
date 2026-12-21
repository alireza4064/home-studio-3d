// Cloud Auth & Multi-Project Sync (Supabase Free Tier + Seamless Local Profile Fallback)
// Also supports instant public sharing via ?share=<uuid> (Supabase) or #s=<encoded> (Serverless URL).

import { createDefaultPlan, encodePlanToHash, decodePlanFromHash } from './state.js';

const LOCAL_USERS_KEY = 'hs_local_users_v1';
const LOCAL_SESSION_KEY = 'hs_local_session_v1';
const SB_CONFIG_KEY = 'hs_supabase_cfg_v1';

// Connected to your Supabase Free Cloud project (Publishable key is safe to be public with RLS enabled!)
export const DEFAULT_SUPABASE_URL = 'https://vityxiuvhxuzyfflcmob.supabase.co';
export const DEFAULT_SUPABASE_ANON_KEY = 'sb_publishable_4ek3mWI34BiudY0MgEWYvw_Zl0goR_-';

export class CloudService {
  constructor() {
    this.sb = null;
    this.user = null; // { id, email, name, mode: 'cloud' | 'local' }
    this.mode = 'local';
  }

  getSupabaseConfig() {
    try {
      const saved = JSON.parse(localStorage.getItem(SB_CONFIG_KEY) || '{}');
      return {
        url: saved.url || DEFAULT_SUPABASE_URL,
        anonKey: saved.anonKey || DEFAULT_SUPABASE_ANON_KEY
      };
    } catch {
      return { url: DEFAULT_SUPABASE_URL, anonKey: DEFAULT_SUPABASE_ANON_KEY };
    }
  }

  saveSupabaseConfig(url, anonKey) {
    localStorage.setItem(SB_CONFIG_KEY, JSON.stringify({ url: (url || '').trim(), anonKey: (anonKey || '').trim() }));
  }

  async init() {
    const cfg = this.getSupabaseConfig();
    if (cfg.url && cfg.anonKey) {
      try {
        let mod;
        try { mod = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm'); }
        catch { mod = await import('https://esm.sh/@supabase/supabase-js@2'); }
        this.sb = mod.createClient(cfg.url, cfg.anonKey);
        this.mode = 'cloud';
        const { data: sessData } = await this.sb.auth.getSession();
        const u = sessData?.session?.user || (await this.sb.auth.getUser()).data?.user;
        if (u) {
          this.user = {
            id: u.id,
            email: u.email,
            name: u.user_metadata?.full_name || u.user_metadata?.name || u.email.split('@')[0],
            avatar: u.user_metadata?.avatar_url || u.user_metadata?.picture || '',
            mode: 'cloud'
          };
          if (window.location.hash && window.location.hash.includes('access_token=')) {
            try { window.history.replaceState({}, document.title, window.location.pathname + window.location.search); } catch {}
          }
        }
        return { mode: 'cloud', user: this.user };
      } catch (err) {
        console.warn('Supabase init failed, falling back to local mode:', err);
      }
    }

    // Local profile session fallback
    this.mode = 'local';
    try {
      const sess = JSON.parse(localStorage.getItem(LOCAL_SESSION_KEY) || 'null');
      if (sess && sess.id) this.user = { ...sess, mode: 'local' };
    } catch {}
    return { mode: 'local', user: this.user };
  }

  // === AUTH ===
  async signUp(email, password, name) {
    email = email.trim().toLowerCase();
    if (!email || !password || password.length < 4) throw new Error('ایمیل و رمز عبور (حداقل ۴ کاراکتر) وارد کنید.');

    if (this.mode === 'cloud' && this.sb) {
      const { data, error } = await this.sb.auth.signUp({
        email,
        password,
        options: { data: { name: name || email.split('@')[0] } }
      });
      if (error) throw error;
      if (data.user) {
        this.user = { id: data.user.id, email: data.user.email, name: name || email.split('@')[0], mode: 'cloud' };
      }
      return this.user;
    }

    // Local profile sign-up
    const users = this._getLocalUsers();
    if (users[email]) throw new Error('این ایمیل قبلاً ثبت شده؛ از بخش ورود استفاده کنید.');
    const id = 'u-' + Date.now();
    users[email] = { id, email, name: name || email.split('@')[0], pass: btoa(unescape(encodeURIComponent(password))) };
    localStorage.setItem(LOCAL_USERS_KEY, JSON.stringify(users));
    this.user = { id, email, name: users[email].name, mode: 'local' };
    localStorage.setItem(LOCAL_SESSION_KEY, JSON.stringify(this.user));
    return this.user;
  }

  async signIn(email, password) {
    email = email.trim().toLowerCase();
    if (!email || !password) throw new Error('ایمیل و رمز عبور را وارد کنید.');

    if (this.mode === 'cloud' && this.sb) {
      const { data, error } = await this.sb.auth.signInWithPassword({ email, password });
      if (error) throw error;
      this.user = {
        id: data.user.id,
        email: data.user.email,
        name: data.user.user_metadata?.name || data.user.email.split('@')[0],
        mode: 'cloud'
      };
      return this.user;
    }

    const users = this._getLocalUsers();
    const u = users[email];
    if (!u || u.pass !== btoa(unescape(encodeURIComponent(password)))) {
      throw new Error('ایمیل یا رمز عبور اشتباه است.');
    }
    this.user = { id: u.id, email: u.email, name: u.name, mode: 'local' };
    localStorage.setItem(LOCAL_SESSION_KEY, JSON.stringify(this.user));
    return this.user;
  }

  async signInWithGoogle() {
    if (this.mode === 'cloud' && this.sb) {
      const { error } = await this.sb.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: window.location.origin + window.location.pathname }
      });
      if (error) throw error;
      return { redirecting: true };
    }
    throw new Error('برای فعال‌سازی ورود واقعی با گوگل، کافیه اتصال رایگان Supabase را از دکمه «تنظیمات ابری» وصل کنید (یا همین الان با ایمیل و رمز وارد شوید).');
  }

  async signOut() {
    if (this.mode === 'cloud' && this.sb) {
      await this.sb.auth.signOut();
    }
    localStorage.removeItem(LOCAL_SESSION_KEY);
    this.user = null;
  }

  _getLocalUsers() {
    try { return JSON.parse(localStorage.getItem(LOCAL_USERS_KEY) || '{}'); } catch { return {}; }
  }

  _localProjectsKey() {
    return 'hs_projects_' + (this.user ? this.user.id : 'guest');
  }

  // === PROJECTS CRUD (Cloud-First Sync across all devices!) ===
  async listProjects() {
    this.lastSyncError = null;
    if (this.mode === 'cloud' && this.sb && this.user) {
      const { data, error } = await this.sb
        .from('projects')
        .select('id, name, data, is_public, updated_at')
        .eq('user_id', this.user.id)
        .order('updated_at', { ascending: false });

      if (error) {
        console.warn('Supabase listProjects error:', error);
        this.lastSyncError = error.message || 'خطا در خواندن از کلود';
      } else if (data && data.length > 0) {
        const cloudPlans = data.map(row => ({
          ...row.data,
          id: row.id,
          name: row.name,
          isPublic: row.is_public,
          updatedAt: row.updated_at
        }));
        try { localStorage.setItem(this._localProjectsKey(), JSON.stringify(cloudPlans)); } catch {}
        return cloudPlans;
      } else {
        // Cloud account has 0 projects yet -> migrate any local/guest plan into Cloud immediately!
        let localSeed = [];
        try {
          const own = JSON.parse(localStorage.getItem(this._localProjectsKey()) || '[]');
          const guest = JSON.parse(localStorage.getItem('hs_projects_guest') || '[]');
          localSeed = (Array.isArray(own) && own.length) ? own : (Array.isArray(guest) ? guest : []);
        } catch {}
        if (localSeed.length > 0) {
          const migrated = [];
          for (const p of localSeed.slice(0, 5)) {
            migrated.push(await this.saveProject({ ...p }));
          }
          return migrated;
        }
      }
    }

    try {
      const raw = JSON.parse(localStorage.getItem(this._localProjectsKey()) || '[]');
      if (Array.isArray(raw) && raw.length > 0) return raw;
    } catch {}
    const def = createDefaultPlan();
    await this.saveProject(def);
    return [def];
  }

  async saveProject(plan) {
    plan.updatedAt = new Date().toISOString();
    const oldId = plan.id;

    if (this.mode === 'cloud' && this.sb && this.user) {
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(plan.id);
      const payload = {
        user_id: this.user.id,
        name: plan.name,
        data: plan,
        is_public: !!plan.isPublic,
        updated_at: plan.updatedAt
      };
      if (isUuid) payload.id = plan.id;

      const { data, error } = await this.sb.from('projects').upsert(payload).select('id').single();
      if (error) {
        console.warn('Supabase saveProject error:', error);
        this.lastSyncError = error.message || 'خطا در ذخیره ابری';
      } else if (data?.id) {
        this.lastSyncError = null;
        plan.id = data.id;
      }
    }

    // Mirror locally (replacing old non-UUID id cleanly so no duplicates ever appear!)
    try {
      const list = JSON.parse(localStorage.getItem(this._localProjectsKey()) || '[]')
        .filter(p => p.id !== oldId && p.id !== plan.id);
      list.unshift(plan);
      localStorage.setItem(this._localProjectsKey(), JSON.stringify(list));
    } catch {}

    return plan;
  }

  async deleteProject(projectId) {
    try {
      const list = JSON.parse(localStorage.getItem(this._localProjectsKey()) || '[]').filter(p => p.id !== projectId);
      localStorage.setItem(this._localProjectsKey(), JSON.stringify(list));
    } catch {}

    if (this.mode === 'cloud' && this.sb && this.user) {
      await this.sb.from('projects').delete().eq('id', projectId).eq('user_id', this.user.id);
    }
  }

  // === SHARING ===
  async buildShareLink(plan) {
    const baseUrl = window.location.origin + window.location.pathname;
    if (this.mode === 'cloud' && this.sb && this.user) {
      plan.isPublic = true;
      const saved = await this.saveProject(plan);
      if (/^[0-9a-f-]{36}$/i.test(saved.id)) {
        return { url: `${baseUrl}?share=${saved.id}`, type: 'cloud' };
      }
    }
    // Instant serverless share URL (works on GitHub Pages without any backend!)
    const encoded = encodePlanToHash(plan);
    return { url: `${baseUrl}#s=${encoded}`, type: 'url' };
  }

  async loadSharedFromUrl() {
    const params = new URLSearchParams(window.location.search);
    const shareId = params.get('share');
    if (shareId && this.mode === 'cloud' && this.sb) {
      const { data, error } = await this.sb.from('projects').select('id, name, data').eq('id', shareId).eq('is_public', true).single();
      if (!error && data?.data) return { ...data.data, name: data.name + ' (اشتراکی)' };
    }

    if (window.location.hash.startsWith('#s=')) {
      try {
        const plan = decodePlanFromHash(window.location.hash.slice(3));
        if (plan && plan.room && Array.isArray(plan.items)) {
          return { ...plan, id: 'shared-' + Date.now(), name: (plan.name || 'نقشه اشتراکی') + ' (اشتراکی)' };
        }
      } catch {}
    }
    return null;
  }
}
