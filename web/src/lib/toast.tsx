import { CircleAlert, CircleCheck, Info } from 'lucide-react';
import { Toaster as Sonner, toast } from 'sonner';

type ToastKind = 'info' | 'error' | 'success';

export function notify(message: string, kind: ToastKind = 'info', image?: string | null): void {
  const icon = image ? <img className="toast-cover" src={image} alt="" referrerPolicy="no-referrer" /> : undefined;
  toast[kind](message, { icon, duration: kind === 'error' ? 6000 : Math.max(3500, message.length * 60) }); // le temps de le lire
}

/** `toast(message, 'success', pochette)` : affiche un message quelques secondes. */
export function useToast() {
  return notify;
}

export function Toaster() {
  return (
    <Sonner
      theme="dark"
      position="bottom-right"
      offset={{ bottom: 'calc(var(--player-h) + 16px)', right: 20 }}
      mobileOffset={{ bottom: 'calc(var(--player-h) + 12px)', left: 16, right: 16 }}
      icons={{ success: <CircleCheck size={20} />, error: <CircleAlert size={20} />, info: <Info size={20} /> }}
      containerAriaLabel="Notifications"
    />
  );
}

export function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}
