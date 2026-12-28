export type MusicScene = 'strategy-map' | 'battle' | 'dungeon' | 'story';

export type MusicTrack = {
  scene: MusicScene;
  name: string;
  file: string;
  startSeconds: number;
  loopSeconds: number;
  tailSeconds: number;
  volume: number;
};

export type MusicSettings = {
  volume: number;
  isMuted: boolean;
};
