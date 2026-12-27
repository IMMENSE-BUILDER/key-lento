export type WeaponId = 'fists' | 'pistol' | 'smg' | 'shotgun' | 'rifle';
export interface Weapon { id: WeaponId; name: string; damage: number; rate: number; spread: number; pellets: number; range: number; clip: number; auto: boolean; kick: number; reload: number; start: number }
const w = (id: WeaponId, name: string, damage: number, rate: number, spread: number, pellets: number, range: number, clip: number, auto: boolean, kick: number, reload: number, start: number): Weapon => ({ id, name, damage, rate, spread, pellets, range, clip, auto, kick, reload, start });
export const WEAPONS: Record<WeaponId, Weapon> = {
  fists: w('fists', 'Fists', 21, 0.34, 0, 1, 1.9, 0, false, 1, 0, 0),
  pistol: w('pistol', 'Pistol', 25, 0.2, 0.025, 1, 34, 12, false, 2, 0.9, 72),
  smg: w('smg', 'SMG', 14, 0.075, 0.075, 1, 30, 30, true, 1.6, 1.2, 180),
  shotgun: w('shotgun', 'Shotgun', 15, 0.72, 0.17, 8, 17, 6, false, 6, 1.4, 30),
  rifle: w('rifle', 'Rifle', 30, 0.12, 0.03, 1, 46, 24, true, 2.6, 1.5, 96),
};
export const WEAPON_ORDER: WeaponId[] = ['fists', 'pistol', 'smg', 'shotgun', 'rifle'];
