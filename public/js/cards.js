// Логиката на картите на събития без DOM (тества се в Node): текстове, кой бутон, обновяване.
// free_seats идва готово от сървъра (смята се в SQL); тук само се показва и се сменя с новата стойност.

export const seatsText = (event) => `Свободни места: ${event.free_seats} от ${event.capacity}`; // AC-2

// cancel — записан си; join — не си член на клуба; full — няма места; register — може да се запишеш.
export function cardAction(event, role) {
  if (event.is_registered) return 'cancel';
  if (!role) return 'join';
  if (event.free_seats <= 0) return 'full';
  return 'register';
}

export const canEdit = (role) => role === 'organizer';

// /api/clubs -> Map(club_id -> 'organizer' | 'member' | null).
export const rolesByClub = (clubs) => new Map(clubs.map((c) => [c.id, c.my_role]));
export const organizesAny = (clubs) => clubs.some((c) => c.my_role === 'organizer');

// AC-6: събитието от отговора на 201 сменя картата си в списъка; останалите не се пипат.
export const replaceEvent = (list, updated) => list.map((e) => (e.id === updated.id ? { ...e, ...updated } : e));

// „Моите записвания“: отписаното събитие изчезва от списъка.
export const removeEvent = (list, id) => list.filter((e) => e.id !== id);

// Клубът от отговора на присъединяването сменя стария; другите не се пипат.
export const replaceClub = (clubs, updated) => clubs.map((c) => (c.id === updated.id ? updated : c));

// AC-11: 204 няма тяло, затова мястото се освобождава тук (не повече от капацитета).
export const afterCancel = (list, id) => list.map((e) => (e.id === id
  ? { ...e, is_registered: false, free_seats: Math.min(e.capacity, e.free_seats + 1) }
  : e));
