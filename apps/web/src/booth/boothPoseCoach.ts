export type BoothPoseGuideId = 'none' | 'solo' | 'couple' | 'barkada';

export const BOOTH_POSE_GUIDES: Array<{ id: BoothPoseGuideId; label: string }> = [
  { id: 'none', label: 'Off' },
  { id: 'solo', label: 'Solo' },
  { id: 'couple', label: 'Couple' },
  { id: 'barkada', label: 'Barkada' },
];

export const BOOTH_POSE_PROMPTS: string[] = [
  'Cheek-heart or finger heart!',
  'Stacked V-signs — lean in close!',
  "Freeze like it's 12°C outside!",
  'Point at the funniest person!',
  'Candid laugh — look at each other!',
  'Cool K-drama stare, no smiling!',
  'Hands on chin — flower pose!',
  'High-angle vibe — look slightly up!',
  'Peace signs by your cheeks!',
  'Everyone lean toward the center!',
  'Surprise face — jaw drop!',
  'Thumbs up for Baguio staycation!',
];

export function getRandomPosePrompt(exclude?: string | null): string {
  const pool = exclude ? BOOTH_POSE_PROMPTS.filter((p) => p !== exclude) : BOOTH_POSE_PROMPTS;
  return pool[Math.floor(Math.random() * pool.length)] || BOOTH_POSE_PROMPTS[0];
}
