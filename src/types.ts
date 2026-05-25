export type JsonObject = Record<string, unknown>;

export type FetchState = 'checking' | 'online' | 'degraded' | 'offline';

export interface RestEnvelope<T = unknown> {
  ok?: T;
  id?: number;
  message?: string;
  error?: unknown;
}

export interface Point {
  x?: number;
  y?: number;
}

export interface Pose {
  theta?: number;
  point?: Point;
}

export interface MissionStatus {
  cycle?: string;
  phase?: string;
  flags?: number;
  pos?: Pose;
  batPct?: number;
  expireM?: number;
  rechrgM?: number;
  error?: number;
  notReady?: number;
  mssnM?: number;
  sqft?: number;
  initiator?: string;
  nMssn?: number;
}

export interface RobotState extends JsonObject {
  name?: string;
  batPct?: number;
  bin?: {
    present?: boolean;
    full?: boolean;
  };
  cap?: JsonObject;
  carpetBoost?: boolean;
  cleanMissionStatus?: MissionStatus;
  cleanSchedule?: WeekSchedule;
  lastCommand?: JsonObject;
  noAutoPasses?: boolean;
  openOnly?: boolean;
  pose?: Pose;
  signal?: {
    rssi?: number;
    snr?: number;
  };
  twoPass?: boolean;
  vacHigh?: boolean;
  binPause?: boolean;
}

export interface WeekSchedule {
  cycle: string[];
  h: number[];
  m: number[];
}

export interface RobotSnapshot {
  battery?: number;
  binFull?: boolean;
  binPresent?: boolean;
  cycle?: string;
  error?: number;
  expireM?: number;
  initiator?: string;
  lastCommand?: JsonObject;
  missionMinutes?: number;
  missionNumber?: number;
  name?: string;
  notReady?: number;
  phase?: string;
  pose?: Pose;
  rechargeMinutes?: number;
  rssi?: number;
  sqft?: number;
}

export interface Preferences {
  alwaysFinish?: boolean;
  carpetBoost?: 'auto' | 'performance' | 'eco';
  cleaningPasses?: 'auto' | 'one' | 'two';
  edgeClean?: boolean;
  name?: string;
}

export interface RoomCommand {
  id: string;
  name: string;
  payload: JsonObject;
  updatedAt: string;
}
