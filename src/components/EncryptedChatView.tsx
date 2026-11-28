import React, { useEffect, useMemo, useState } from 'react';
import { Eye, EyeOff, KeyRound, Lock, Send, ShieldCheck, Users } from 'lucide-react';
import { ChatMessage, Member } from '../types';
import { decryptChannelMessage } from '../lib/crypto';
import { Dictionary } from '../i18n/translations';

interface EncryptedChatViewProps {
  messages: ChatMessage[];
  members: Member[];
  currentUser: Member | null;
  fingerprint: string;
  activeChannel: string;
  onSelectChannel: (channelId: string) => void;
  onSendMessage: (channelId: string, plaintext: string, encrypt: boolean) => Promise<void>;
  t: Dictionary;
}

const CHANNELS = [
  { id: 'umum', name: 'Ruang Umum Komunitas', desc: 'Koordinasi lintas korwil & pengumuman pengurus' },
  { id: 'pengawalan', name: 'Pengawalan & Pantauan Rute', desc: 'Laporan kondisi lalu lintas, cuaca, & posko' },
  { id: 'pasar', name: 'Diskusi Pasar & Kurir', desc: 'Negosiasi stok, pengiriman paket antar anggota' },
];

export const EncryptedChatView: React.FC<EncryptedChatViewProps> = ({
  messages,
  members,
  currentUser,
  fingerprint,
  activeChannel,
  onSelectChannel,
  onSendMessage,
  t,
}) => {
  const [text, setText] = useState('');
  const [encryptMode, setEncryptMode] = useState(true);
  const [showCipherInspector, setShowCipherInspector] = useState(false);
  const [decryptedMap, setDecryptedMap] = useState<Record<string, string>>({});
  const [sending, setSending] = useState(false);

  const channelMessages = useMemo(
    () => messages.filter((m) => m.channelId === activeChannel),
    [messages, activeChannel]
  );

  useEffect(() => {
    let active = true;
    const decodeAll = async () => {
      const updates: Record<string, string> = {};
      for (const msg of channelMessages) {
        if (msg.isEncrypted && msg.ciphertext && !decryptedMap[msg.id]) {
          updates[msg.id] = await decryptChannelMessage(
            msg.channelId,
            msg.ciphertext,
            msg.iv
          );
        }
      }
      if (active && Object.keys(updates).length > 0) {
        setDecryptedMap((prev) => ({ ...prev, ...updates }));
      }
    };
    decodeAll();
    return () => {
      active = false;
    };
  }, [channelMessages, decryptedMap]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    setSending(true);
    try {
      await onSendMessage(activeChannel, text.trim(), encryptMode);
      setText('');
    } finally {
      setSending(false);
    }
  };

  const dmTargets = useMemo(
    () => members.filter((m) => m.id !== currentUser?.id),
    [members, currentUser]
  );

  const activeChannelTitle = useMemo(() => {
    const ch = CHANNELS.find((c) => c.id === activeChannel);
    if (ch) return ch.name;
    const dmMember = members.find((m) => `dm-${m.id}` === activeChannel || activeChannel.includes(m.id));
    return dmMember ? `Chat Langsung · ${dmMember.name} (${dmMember.callsign})` : 'Saluran Komunitas';
  }, [activeChannel, members]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
      {/* Channels & DM Sidebar */}
      <div className="lg:col-span-4 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-4 flex flex-col justify-between space-y-5">
        <div className="space-y-4">
          <div>
            <h2 className="font-display text-sm font-bold text-neutral-950 dark:text-white px-2">
              Saluran Koordinasi
            </h2>
            <div className="mt-2 space-y-1">
              {CHANNELS.map((ch) => (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => onSelectChannel(ch.id)}
                  className={`w-full text-left rounded-xl px-3 py-2.5 transition-colors ${
                    activeChannel === ch.id
                      ? 'bg-neutral-950 text-white dark:bg-white dark:text-neutral-950'
                      : 'text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800'
                  }`}
                >
                  <div className="text-xs font-bold">{ch.name}</div>
                  <div
                    className={`text-[11px] mt-0.5 ${
                      activeChannel === ch.id
                        ? 'text-neutral-300 dark:text-neutral-600'
                        : 'text-neutral-500'
                    }`}
                  >
                    {ch.desc}
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="pt-3 border-t border-neutral-100 dark:border-neutral-800">
            <div className="flex items-center gap-2 px-2 text-xs font-bold text-neutral-950 dark:text-white">
              <Users className="w-3.5 h-3.5 text-red-600" />
              <span>Pesan Pribadi Anggota (E2EE)</span>
            </div>
            <div className="mt-2 space-y-1 max-h-[240px] overflow-y-auto">
              {dmTargets.map((m) => {
                const dmId = `dm-${[currentUser?.id || 'guest', m.id].sort().join('-')}`;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onSelectChannel(dmId)}
                    className={`w-full text-left rounded-xl px-3 py-2 flex items-center justify-between text-xs transition-colors ${
                      activeChannel === dmId
                        ? 'bg-red-600 text-white'
                        : 'text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800'
                    }`}
                  >
                    <span className="font-semibold truncate">{m.name}</span>
                    <span className="font-mono-tabular text-[11px] opacity-80 shrink-0">
                      {m.callsign}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Web Crypto E2EE Key Fingerprint Card */}
        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950 p-3 space-y-1.5">
          <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-400">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>{t.e2eeActive}</span>
          </div>
          <div className="flex items-center gap-1.5 text-[11px] font-mono-tabular text-neutral-500 break-all">
            <KeyRound className="w-3.5 h-3.5 shrink-0 text-amber-500" />
            <span>ECDH P-256: {fingerprint}</span>
          </div>
        </div>
      </div>

      {/* Chat Conversation Pane */}
      <div className="lg:col-span-8 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 flex flex-col h-[560px]">
        <div className="px-5 py-4 border-b border-neutral-200 dark:border-neutral-800 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-neutral-950 dark:text-white">
              {activeChannelTitle}
            </h2>
            <p className="text-xs text-neutral-500">
              Pesan dienkripsi di perangkat Anda sebelum dikirim ke jaringan WebSocket.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setShowCipherInspector(!showCipherInspector)}
            className="flex items-center gap-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 px-3 py-1.5 text-xs font-semibold text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800"
          >
            {showCipherInspector ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            <span>{showCipherInspector ? 'Tutup Ciphertext' : 'Inspeksi Ciphertext'}</span>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {channelMessages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center text-sm text-neutral-500">
              <Lock className="w-6 h-6 text-neutral-400 mb-2" />
              <p>Belum ada pesan di saluran ini. Mulai koordinasi terenkripsi Anda.</p>
            </div>
          ) : (
            channelMessages.map((msg) => {
              const isMine = currentUser && msg.senderId === currentUser.id;
              const bodyText = msg.isEncrypted
                ? decryptedMap[msg.id] || 'Mendekripsi...'
                : msg.plaintextPreview || '';
              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                >
                  <div className="flex items-center gap-1.5 text-[11px] text-neutral-500 mb-1">
                    <span className="font-mono-tabular font-bold text-red-600 dark:text-red-400">
                      {msg.senderCallsign}
                    </span>
                    <span>·</span>
                    <span className="font-semibold text-neutral-800 dark:text-neutral-200">
                      {msg.senderName}
                    </span>
                    {msg.isEncrypted && (
                      <>
                        <span>·</span>
                        <Lock className="w-3 h-3 text-emerald-600 inline" />
                      </>
                    )}
                    <span>·</span>
                    <span className="font-mono-tabular">
                      {new Date(msg.createdAt).toLocaleTimeString('id-ID', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>

                  <div
                    className={`max-w-[85%] sm:max-w-[72%] rounded-2xl px-4 py-2.5 text-sm ${
                      isMine
                        ? 'bg-neutral-950 text-white dark:bg-white dark:text-neutral-950'
                        : 'bg-neutral-100 text-neutral-950 dark:bg-neutral-800 dark:text-neutral-100'
                    }`}
                  >
                    <p className="leading-relaxed break-words">{bodyText}</p>
                    {showCipherInspector && msg.isEncrypted && (
                      <div className="mt-2 pt-2 border-t border-white/15 dark:border-black/15 font-mono-tabular text-[10px] opacity-75 break-all">
                        AES-GCM Ciphertext: {msg.ciphertext.slice(0, 64)}...
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        <form
          onSubmit={handleSubmit}
          className="p-4 border-t border-neutral-200 dark:border-neutral-800 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5"
        >
          <label className="flex items-center gap-1.5 text-xs font-semibold text-neutral-600 dark:text-neutral-300 cursor-pointer shrink-0">
            <input
              type="checkbox"
              checked={encryptMode}
              onChange={(e) => setEncryptMode(e.target.checked)}
              className="accent-red-600 h-4 w-4"
            />
            <Lock className="w-3.5 h-3.5 text-emerald-600" />
            <span>E2EE</span>
          </label>

          <input
            type="text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Ketik laporan rute, kondisi lalu lintas, atau pesan koordinasi..."
            className="flex-1 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 px-3.5 py-2.5 text-sm text-neutral-950 dark:text-white"
          />

          <button
            type="submit"
            disabled={sending || !text.trim()}
            className="flex items-center justify-center gap-2 rounded-xl bg-red-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-red-700 transition-colors disabled:opacity-40 whitespace-nowrap min-h-[42px]"
          >
            <Send className="w-4 h-4" />
            <span>Kirim</span>
          </button>
        </form>
      </div>
    </div>
  );
};
