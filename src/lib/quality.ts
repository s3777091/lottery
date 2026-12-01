// Which encoding of the effect clips this machine plays: chosen per machine (per browser) with the effects
// package in Admin > Cài đặt, so a weak show machine can use 1080p while others keep 2K. Kept in
// localStorage, which the admin and show pages share. null until a choice is made (the show then plays 2K).
import { isVideoQuality, type VideoQuality } from './types';

export const QUALITY_KEY = 'lottery:videoQuality';

export function machineQuality(): VideoQuality | null {
  try {
    const v = window.localStorage.getItem(QUALITY_KEY);
    return isVideoQuality(v) ? v : null;
  } catch {
    return null;
  }
}

export function setMachineQuality(q: VideoQuality) {
  try {
    window.localStorage.setItem(QUALITY_KEY, q);
  } catch {
    throw new Error('Trình duyệt chưa cho phép lưu lựa chọn gói hiệu ứng.');
  }
}
