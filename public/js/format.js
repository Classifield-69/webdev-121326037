// Дата и час на български. Без timeZone — в часовата зона на браузъра (тя е и тази на формата).
export function formatStart(iso, { timeZone } = {}) {
  return new Intl.DateTimeFormat('bg-BG', {
    weekday: 'short', day: 'numeric', month: 'long', year: 'numeric',
    hour: '2-digit', minute: '2-digit', timeZone,
  }).format(new Date(iso));
}
