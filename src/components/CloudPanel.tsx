/**
 * "Lưu thiết kế" (Save design): save / open designs (DesignInput schema 2) in the user's account (Supabase, e-mail
 * magic link), plus a local .json download / open that works without an account. Rendered inside the shell's Drawer.
 * Two groups (.ui-group, hairline between them), .label sub-heads, one Notice for the outcome.
 * Table `designs` (supabase/migrations): id, name (1–120 chars), input jsonb, updated_at.
 */
import type { Session } from '@supabase/supabase-js';
import { Check, Download, FolderOpen, LogOut, Mail, Save, Trash2, Upload } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { sanitizeDesignInput, useDesign, useUi } from '../app/store';
import type { DesignInput } from '../core/types';
import { supabase } from '../lib/supabase';
import { Badge, Button, Field, Notice, useFieldContext } from '../ui';

export interface CurrentDesign {
  id: string;
  name: string;
}

interface Row {
  id: string;
  name: string;
  input: unknown;
  updated_at: string;
}

const S = {
  vi: {
    cloud: 'Lưu vào tài khoản',
    notConfigured: 'Chưa cấu hình lưu vào tài khoản. Thêm VITE_SUPABASE_URL và VITE_SUPABASE_PUBLISHABLE_KEY vào .env.local rồi chạy lại.',
    signInHint: 'Nhập email để nhận link đăng nhập. Thiết kế lưu trong tài khoản mở được trên mọi thiết bị.',
    email: 'Email',
    sendLink: 'Gửi link đăng nhập',
    linkSent: 'Đã gửi link. Mở email và bấm vào link để đăng nhập.',
    signOut: 'Đăng xuất',
    designName: 'Tên thiết kế',
    save: 'Lưu thiết kế',
    saveAsNew: 'Lưu thành bản mới',
    saved: 'Đã lưu',
    open: 'Mở',
    del: 'Xóa',
    confirmDel: 'Bấm lần nữa để xóa',
    noDesigns: 'Chưa có thiết kế nào.',
    loading: 'Đang tải…',
    untitled: 'Đài cọc mới',
    oldFormat: 'Định dạng cũ',
    oldFormatHint: 'Thiết kế lưu bằng phiên bản trước, không mở được trong phiên bản này.',
    opened: (n: string) => `Đã mở “${n}”.`,
    current: 'Đang mở',
    list: 'Thiết kế đã lưu',
    local: 'Tệp trên máy',
    localHint: 'Tải số liệu về máy dưới dạng .json hoặc mở lại một tệp đã tải.',
    download: 'Tải tệp .json',
    upload: 'Mở tệp .json',
    badFile: 'Tệp không phải số liệu đài cọc của ứng dụng này.',
    fileOpened: (n: string) => `Đã mở tệp “${n}”.`,
  },
  en: {
    cloud: 'Save to your account',
    notConfigured: 'Saving to an account is not set up. Add VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY to .env.local and restart.',
    signInHint: 'Enter your email to get a sign-in link. Designs are saved to your account and open on any device.',
    email: 'Email',
    sendLink: 'Send sign-in link',
    linkSent: 'Link sent. Open the email and click the link to sign in.',
    signOut: 'Sign out',
    designName: 'Design name',
    save: 'Save design',
    saveAsNew: 'Save as new',
    saved: 'Saved',
    open: 'Open',
    del: 'Delete',
    confirmDel: 'Click again to delete',
    noDesigns: 'No saved designs yet.',
    loading: 'Loading…',
    untitled: 'New pile cap',
    oldFormat: 'Old format',
    oldFormatHint: 'Saved by an earlier version; it cannot be opened in this one.',
    opened: (n: string) => `Opened “${n}”.`,
    current: 'Open now',
    list: 'Saved designs',
    local: 'File on this device',
    localHint: 'Download the input as a .json file, or open a file you downloaded before.',
    download: 'Download .json',
    upload: 'Open .json',
    badFile: 'This file is not a pile-cap input from this app.',
    fileOpened: (n: string) => `Opened file “${n}”.`,
  },
};

const clampName = (n: string, fallback: string) => (n.trim() || fallback).slice(0, 120);

export default function CloudPanel({ current, onCurrentChange }: { current: CurrentDesign | null; onCurrentChange: (d: CurrentDesign | null) => void }) {
  const { lang } = useUi();
  const s = S[lang];
  const { input, replace, update } = useDesign();
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  return (
    <div className="flex flex-col">
      {supabase ? (
        <CloudSection
          input={input}
          current={current}
          onCurrentChange={onCurrentChange}
          onLoad={(next, row) => {
            replace(next);
            onCurrentChange({ id: row.id, name: row.name });
            setNotice(s.opened(row.name));
          }}
          onRename={(name) => update({ name })}
          setNotice={setNotice}
          setError={setError}
        />
      ) : (
        <section className="ui-group flex flex-col gap-2">
          <h3 className="label">{s.cloud}</h3>
          <p className="text-sm text-ink-2">{s.notConfigured}</p>
        </section>
      )}

      <LocalFileSection
        input={input}
        onLoad={(next, fileName) => {
          replace(next);
          onCurrentChange(null);
          setNotice(s.fileOpened(fileName));
        }}
        setNotice={setNotice}
        setError={setError}
      />

      {/* Always mounted so the outcome is announced; the Notice takes no space until there is one. */}
      <div role="status" aria-live="polite" className="empty:hidden mt-4">
        {error ? (
          <Notice tone="bad">{error}</Notice>
        ) : notice ? (
          <Notice tone="ok">{notice}</Notice>
        ) : null}
      </div>
    </div>
  );
}

function CloudSection({
  input,
  current,
  onCurrentChange,
  onLoad,
  onRename,
  setNotice,
  setError,
}: {
  input: DesignInput;
  current: CurrentDesign | null;
  onCurrentChange: (d: CurrentDesign | null) => void;
  onLoad: (input: DesignInput, row: Row) => void;
  onRename: (name: string) => void;
  setNotice: (m: string) => void;
  setError: (m: string) => void;
}) {
  const { lang } = useUi();
  const s = S[lang];
  const sb = supabase!;
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [email, setEmail] = useState('');
  const [name, setName] = useState(current?.name ?? input.name ?? '');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmId, setConfirmId] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    sb.auth.getSession().then(({ data }) => {
      if (!alive) return;
      setSession(data.session);
      setReady(true);
    });
    const { data } = sb.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => {
      alive = false;
      data.subscription.unsubscribe();
    };
  }, [sb]);

  // Bump to reload the list.
  const [reload, setReload] = useState(0);
  const refresh = useCallback(() => setReload((k) => k + 1), []);
  const userId = session?.user.id ?? null;

  useEffect(() => {
    if (!userId) return;
    let alive = true;
    sb.from('designs')
      .select('id, name, input, updated_at')
      .order('updated_at', { ascending: false })
      .then(({ data, error }) => {
        if (!alive) return;
        if (error) setError(error.message);
        else setRows((data ?? []) as Row[]);
      });
    return () => {
      alive = false;
    };
  }, [sb, userId, reload, setError]);

  useEffect(() => {
    if (!confirmId) return;
    const t = window.setTimeout(() => setConfirmId(null), 3000);
    return () => window.clearTimeout(t);
  }, [confirmId]);

  const run = async (fn: () => Promise<string | null | undefined | void>) => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const message = await fn();
      if (message) setError(message);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const sendLink = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const redirect = window.location.origin + window.location.pathname;
      const { error } = await sb.auth.signInWithOtp({ email: email.trim(), options: { emailRedirectTo: redirect } });
      if (!error) setSent(true);
      return error?.message;
    });
  };

  const save = (asNew: boolean) =>
    run(async () => {
      const finalName = clampName(name, s.untitled);
      const payload: DesignInput = { ...input, name: finalName };
      const { data, error } =
        !asNew && current
          ? await sb.from('designs').update({ name: finalName, input: payload, updated_at: new Date().toISOString() }).eq('id', current.id).select('id, name').single()
          : await sb.from('designs').insert({ name: finalName, input: payload }).select('id, name').single();
      if (error) return error.message;
      setName(finalName);
      if (input.name !== finalName) onRename(finalName);
      onCurrentChange(data as CurrentDesign);
      setNotice(`${s.saved} · ${finalName}`);
      refresh();
    });

  const open = (row: Row) => {
    const parsed = sanitizeDesignInput(row.input);
    if (!parsed) {
      setError(s.oldFormatHint);
      return;
    }
    setError('');
    setName(row.name);
    onLoad({ ...parsed, name: row.name }, row);
  };

  const remove = (row: Row) => {
    if (confirmId !== row.id) {
      setConfirmId(row.id);
      return;
    }
    setConfirmId(null);
    void run(async () => {
      const { error } = await sb.from('designs').delete().eq('id', row.id);
      if (error) return error.message;
      if (current?.id === row.id) onCurrentChange(null);
      refresh();
    });
  };

  if (!ready)
    return (
      <section className="ui-group" aria-busy="true">
        <p className="text-sm text-ink-3">{s.loading}</p>
      </section>
    );

  if (!session) {
    return (
      <section className="ui-group flex flex-col gap-3">
        <h3 className="label">{s.cloud}</h3>
        <p className="text-sm text-ink-2">{s.signInHint}</p>
        {sent ? (
          <Notice tone="ok" icon={<Check size={16} strokeWidth={2} aria-hidden="true" />} role="status">
            {s.linkSent}
          </Notice>
        ) : (
          <form className="flex flex-col gap-3" onSubmit={sendLink}>
            <Field label={s.email} layout="stack">
              <TextInput type="email" required autoComplete="email" value={email} onChange={setEmail} />
            </Field>
            <Button type="submit" variant="primary" className="self-start" icon={<Mail size={16} strokeWidth={2} aria-hidden="true" />} disabled={busy || !email.trim()}>
              {s.sendLink}
            </Button>
          </form>
        )}
      </section>
    );
  }

  return (
    <section className="ui-group flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h3 className="label">{s.cloud}</h3>
          <p className="mt-1 truncate text-xs text-ink-3">{session.user.email}</p>
        </div>
        <Button size="sm" variant="ghost" icon={<LogOut size={14} strokeWidth={2} aria-hidden="true" />} onClick={() => void sb.auth.signOut()}>
          {s.signOut}
        </Button>
      </div>

      <Field label={s.designName} layout="stack">
        <TextInput value={name} onChange={setName} placeholder={s.untitled} maxLength={120} />
      </Field>
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" icon={<Save size={16} strokeWidth={2} aria-hidden="true" />} disabled={busy} onClick={() => void save(false)}>
          {s.save}
        </Button>
        {current && (
          <Button disabled={busy} onClick={() => void save(true)}>
            {s.saveAsNew}
          </Button>
        )}
      </div>

      <h4 className="label mt-1">{s.list}</h4>
      <ul className="m-0 flex list-none flex-col border-t border-rule-2 p-0">
        {rows === null && <li className="py-3 text-sm text-ink-3">{s.loading}</li>}
        {rows?.length === 0 && <li className="py-3 text-sm text-ink-3">{s.noDesigns}</li>}
        {rows?.map((row) => {
          const valid = sanitizeDesignInput(row.input) !== null;
          const isCurrent = current?.id === row.id;
          return (
            <li key={row.id} className="flex items-center gap-2 border-b border-rule-2 py-2">
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2">
                  <span className={`truncate text-base ${isCurrent ? 'font-semibold' : ''}`}>{row.name}</span>
                  {isCurrent && <Badge tone="accent">{s.current}</Badge>}
                  {!valid && (
                    <Badge tone="warn" title={s.oldFormatHint}>
                      {s.oldFormat}
                    </Badge>
                  )}
                </span>
                <span className="num mt-1 block text-xs text-ink-3">{new Date(row.updated_at).toLocaleString(lang === 'vi' ? 'vi-VN' : 'en-GB')}</span>
              </span>
              <Button size="sm" icon={<FolderOpen size={14} strokeWidth={2} aria-hidden="true" />} disabled={!valid || busy} onClick={() => open(row)}>
                {s.open}
              </Button>
              <Button
                size="sm"
                variant={confirmId === row.id ? 'danger' : 'ghost'}
                icon={<Trash2 size={14} strokeWidth={2} aria-hidden="true" />}
                aria-label={confirmId === row.id ? s.confirmDel : `${s.del} ${row.name}`}
                title={confirmId === row.id ? s.confirmDel : s.del}
                disabled={busy}
                onClick={() => remove(row)}
              >
                {confirmId === row.id ? s.del : null}
              </Button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function LocalFileSection({
  input,
  onLoad,
  setNotice,
  setError,
}: {
  input: DesignInput;
  onLoad: (input: DesignInput, fileName: string) => void;
  setNotice: (m: string) => void;
  setError: (m: string) => void;
}) {
  const { lang } = useUi();
  const s = S[lang];
  const fileRef = useRef<HTMLInputElement>(null);

  const download = () => {
    const blob = new Blob([JSON.stringify(input, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const base = (input.name || 'dai-coc').replace(/[\\/:*?"<>|]+/g, '-').trim() || 'dai-coc';
    a.href = url;
    a.download = `${base}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    setNotice('');
    try {
      const parsed = sanitizeDesignInput(JSON.parse(await file.text()));
      if (!parsed) {
        setError(s.badFile);
        return;
      }
      onLoad(parsed, file.name);
    } catch {
      setError(s.badFile);
    }
  };

  return (
    <section className="ui-group flex flex-col gap-3">
      <h3 className="label">{s.local}</h3>
      <p className="text-sm text-ink-2">{s.localHint}</p>
      <div className="flex flex-wrap gap-2">
        <Button icon={<Download size={16} strokeWidth={2} aria-hidden="true" />} onClick={download}>
          {s.download}
        </Button>
        <Button icon={<Upload size={16} strokeWidth={2} aria-hidden="true" />} onClick={() => fileRef.current?.click()}>
          {s.upload}
        </Button>
        <input ref={fileRef} type="file" accept="application/json,.json" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => void onFile(e)} />
      </div>
    </section>
  );
}

/** Plain text field in the same well as NumberInput; the surrounding <Field> supplies id, label and hints. */
function TextInput({ value, onChange, placeholder, maxLength, type = 'text', autoComplete, required }: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  maxLength?: number;
  type?: 'text' | 'email';
  autoComplete?: string;
  required?: boolean;
}) {
  const field = useFieldContext();
  return (
    <div className="ui-num">
      <input
        id={field?.id}
        aria-describedby={field?.describedBy}
        type={type}
        inputMode={type === 'email' ? 'email' : undefined}
        autoComplete={autoComplete}
        required={required}
        style={{ textAlign: 'left', fontFamily: 'var(--f-ui)' }}
        value={value}
        placeholder={placeholder}
        maxLength={maxLength}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}
