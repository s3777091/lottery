import 'server-only';

// The clips are ~1 GB, so they live outside the repo: MEDIA_DIR is the folder holding the effect*.mp4 files.
// The fallback is the folder of the original development machine.
export const mediaDir = () => process.env.MEDIA_DIR || String.raw`D:\jetsona\storage\Permission\Data`;
