export function formatWhatsappDisplay(raw?: string): string {
  const cleaned = (raw || '').trim();
  return cleaned || 'Belum terdaftar';
}

export function buildWhatsappUrl(raw?: string): string | null {
  const digits = (raw || '').replace(/\D/g, '');
  if (digits.length < 8) return null;
  const normalized = digits.startsWith('0')
    ? `62${digits.slice(1)}`
    : digits.startsWith('62')
    ? digits
    : digits.startsWith('8')
    ? `62${digits}`
    : digits;
  return `https://wa.me/${normalized}`;
}

export async function copyWhatsappText(text: string): Promise<boolean> {
  if (!text.trim()) return false;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text.trim());
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text.trim();
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}
