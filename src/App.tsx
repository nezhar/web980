import {
  Battery,
  CalendarDays,
  Check,
  CircleStop,
  ClipboardList,
  Gauge,
  Home,
  Map,
  Pause,
  Play,
  Plus,
  Power,
  RefreshCw,
  Save,
  Settings2,
  Trash2,
  Wifi,
  X,
  type LucideIcon
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { apiGet, apiPost, ApiError } from './api';
import type {
  FetchState,
  JsonObject,
  MissionStatus,
  Pose,
  Preferences,
  RobotSnapshot,
  RobotState,
  RoomCommand,
  WeekSchedule
} from './types';

type TabKey = 'dashboard' | 'rooms' | 'schedule' | 'settings' | 'diagnostics';

interface AppData {
  capabilities?: JsonObject;
  config?: JsonObject;
  error?: string;
  fetchState: FetchState;
  lastUpdated?: string;
  mission?: unknown;
  preferences?: unknown;
  protocol?: JsonObject;
  schedule?: unknown;
  state?: unknown;
  sys?: unknown;
  version?: JsonObject;
  wireless?: unknown;
}

interface ActionItem {
  key: 'start' | 'pause' | 'resume' | 'dock' | 'stop';
  label: string;
  icon: LucideIcon;
  path: string;
  tone?: 'primary' | 'danger';
}

const actions: ActionItem[] = [
  { key: 'start', label: 'Clean', icon: Play, path: '/api/local/action/start', tone: 'primary' },
  { key: 'pause', label: 'Pause', icon: Pause, path: '/api/local/action/pause' },
  { key: 'resume', label: 'Resume', icon: Play, path: '/api/local/action/resume' },
  { key: 'dock', label: 'Dock', icon: Home, path: '/api/local/action/dock' },
  { key: 'stop', label: 'Stop', icon: CircleStop, path: '/api/local/action/stop', tone: 'danger' }
];

const tabs: Array<{ key: TabKey; label: string; icon: LucideIcon }> = [
  { key: 'dashboard', label: 'Status', icon: Gauge },
  { key: 'rooms', label: 'Rooms', icon: Map },
  { key: 'schedule', label: 'Schedule', icon: CalendarDays },
  { key: 'settings', label: 'Settings', icon: Settings2 },
  { key: 'diagnostics', label: 'Details', icon: ClipboardList }
];

const dayLabels = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const storageKey = 'web980.rooms';

const initialData: AppData = {
  fetchState: 'checking'
};

function isRecord(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function valueOf<T = unknown>(settled: PromiseSettledResult<T>): T | undefined {
  return settled.status === 'fulfilled' ? settled.value : undefined;
}

function errorOf(settled: PromiseSettledResult<unknown>): string | undefined {
  if (settled.status === 'fulfilled') return undefined;
  const reason = settled.reason;
  if (reason instanceof ApiError) return reason.message;
  if (reason instanceof Error) return reason.message;
  return String(reason);
}

function unwrap<T = unknown>(value: unknown): T | undefined {
  if (isRecord(value) && Object.prototype.hasOwnProperty.call(value, 'ok')) {
    return value.ok as T;
  }
  return value as T | undefined;
}

function asNumber(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
}

function asBoolean(value: unknown): boolean | undefined {
  return typeof value === 'boolean' ? value : undefined;
}

function asPose(value: unknown): Pose | undefined {
  if (!isRecord(value)) return undefined;
  const point = isRecord(value.point) ? value.point : undefined;
  return {
    theta: asNumber(value.theta),
    point: point ? { x: asNumber(point.x), y: asNumber(point.y) } : undefined
  };
}

function asMissionStatus(value: unknown): MissionStatus | undefined {
  if (!isRecord(value)) return undefined;
  return {
    cycle: typeof value.cycle === 'string' ? value.cycle : undefined,
    phase: typeof value.phase === 'string' ? value.phase : undefined,
    flags: asNumber(value.flags),
    pos: asPose(value.pos),
    batPct: asNumber(value.batPct),
    expireM: asNumber(value.expireM),
    rechrgM: asNumber(value.rechrgM),
    error: asNumber(value.error),
    notReady: asNumber(value.notReady),
    mssnM: asNumber(value.mssnM),
    sqft: asNumber(value.sqft),
    initiator: typeof value.initiator === 'string' ? value.initiator : undefined,
    nMssn: asNumber(value.nMssn)
  };
}

function formatDateTime(value?: string): string {
  if (!value) return 'Never';
  return new Intl.DateTimeFormat(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  }).format(new Date(value));
}

function labelize(value?: string): string {
  if (!value) return 'Unknown';
  return value
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[-_]/g, ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function normalizeSchedule(input: unknown): WeekSchedule | undefined {
  const unwrapped = unwrap(input);
  const source = isRecord(unwrapped) && isRecord(unwrapped.cleanSchedule)
    ? unwrapped.cleanSchedule
    : unwrapped;

  if (!isRecord(source) || !Array.isArray(source.cycle) || !Array.isArray(source.h) || !Array.isArray(source.m)) {
    return undefined;
  }

  const cycle = source.cycle;
  const h = source.h;
  const m = source.m;

  return {
    cycle: dayLabels.map((_, index) => String(cycle[index] ?? 'none')),
    h: dayLabels.map((_, index) => asNumber(h[index]) ?? 9),
    m: dayLabels.map((_, index) => asNumber(m[index]) ?? 0)
  };
}

function createDefaultSchedule(): WeekSchedule {
  return {
    cycle: dayLabels.map(() => 'none'),
    h: dayLabels.map(() => 9),
    m: dayLabels.map(() => 0)
  };
}

function normalizeRobotState(value: unknown): RobotState | undefined {
  const state = unwrap(value);
  return isRecord(state) ? state as RobotState : undefined;
}

function normalizeSnapshot(data: AppData): RobotSnapshot {
  const mission = unwrap(data.mission);
  const missionRecord = isRecord(mission) ? mission : undefined;
  const state = normalizeRobotState(data.state);
  const missionStatus = asMissionStatus(missionRecord?.cleanMissionStatus)
    ?? asMissionStatus(missionRecord)
    ?? asMissionStatus(state?.cleanMissionStatus);
  const pose = asPose(missionRecord?.pose)
    ?? asPose(missionRecord?.pos)
    ?? asPose(missionStatus?.pos)
    ?? asPose(state?.pose);
  const binRecord = isRecord(missionRecord?.bin) ? missionRecord.bin : state?.bin;
  const signal = isRecord(state?.signal) ? state.signal : undefined;

  return {
    battery: asNumber(missionRecord?.batPct) ?? missionStatus?.batPct ?? state?.batPct,
    binFull: asBoolean(binRecord?.full),
    binPresent: asBoolean(binRecord?.present),
    cycle: missionStatus?.cycle,
    error: missionStatus?.error,
    expireM: missionStatus?.expireM,
    initiator: missionStatus?.initiator,
    lastCommand: isRecord(state?.lastCommand) ? state.lastCommand : undefined,
    missionMinutes: missionStatus?.mssnM,
    missionNumber: missionStatus?.nMssn,
    name: typeof state?.name === 'string' ? state.name : undefined,
    notReady: missionStatus?.notReady,
    phase: missionStatus?.phase,
    pose,
    rechargeMinutes: missionStatus?.rechrgM,
    rssi: asNumber(signal?.rssi),
    sqft: missionStatus?.sqft
  };
}

function normalizePreferences(data: AppData): Preferences {
  const prefs = unwrap(data.preferences);
  const prefsRecord = isRecord(prefs) ? prefs : undefined;
  const state = normalizeRobotState(data.state);
  const cleaningPrefs = isRecord(prefsRecord?.cleaningPreferences)
    ? prefsRecord.cleaningPreferences
    : undefined;
  const source = state ?? cleaningPrefs ?? prefsRecord;

  let carpetBoost: Preferences['carpetBoost'];
  const rawCarpetBoost = source && typeof source.carpetBoost === 'string' ? source.carpetBoost : undefined;
  if (rawCarpetBoost === 'auto' || rawCarpetBoost === 'performance' || rawCarpetBoost === 'eco') {
    carpetBoost = rawCarpetBoost;
  } else if (state?.vacHigh === true) {
    carpetBoost = 'performance';
  } else if (state?.carpetBoost === true) {
    carpetBoost = 'auto';
  } else if (state?.carpetBoost === false || state?.vacHigh === false) {
    carpetBoost = 'eco';
  }

  let cleaningPasses: Preferences['cleaningPasses'];
  const rawPasses = source && typeof source.cleaningPasses === 'string' ? source.cleaningPasses : undefined;
  if (rawPasses === 'auto') cleaningPasses = 'auto';
  if (rawPasses === '1' || rawPasses === 'one') cleaningPasses = 'one';
  if (rawPasses === '2' || rawPasses === 'two') cleaningPasses = 'two';
  if (!cleaningPasses && state) {
    if (state.noAutoPasses === false) cleaningPasses = 'auto';
    if (state.noAutoPasses === true && state.twoPass === true) cleaningPasses = 'two';
    if (state.noAutoPasses === true && state.twoPass !== true) cleaningPasses = 'one';
  }

  const edgeClean = asBoolean(source?.edgeClean) ?? (state?.openOnly === undefined ? undefined : !state.openOnly);
  const alwaysFinish = asBoolean(source?.alwaysFinish) ?? (state?.binPause === undefined ? undefined : !state.binPause);
  const name = typeof state?.name === 'string'
    ? state.name
    : typeof prefsRecord?.name === 'string'
      ? prefsRecord.name
      : undefined;

  return {
    alwaysFinish,
    carpetBoost,
    cleaningPasses,
    edgeClean,
    name
  };
}

function loadRooms(): RoomCommand[] {
  try {
    const stored = window.localStorage.getItem(storageKey);
    const parsed = stored ? JSON.parse(stored) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is RoomCommand => {
      return isRecord(item)
        && typeof item.id === 'string'
        && typeof item.name === 'string'
        && isRecord(item.payload)
        && typeof item.updatedAt === 'string';
    });
  } catch {
    return [];
  }
}

function saveRooms(rooms: RoomCommand[]): void {
  window.localStorage.setItem(storageKey, JSON.stringify(rooms));
}

function extractRoomPayload(command?: JsonObject): JsonObject | undefined {
  if (!command) return undefined;
  const source = isRecord(command.args) ? command.args : command;
  if (!isRecord(source) || !Array.isArray(source.regions)) return undefined;
  if (typeof source.pmap_id !== 'string' || typeof source.user_pmapv_id !== 'string') return undefined;

  const payload: JsonObject = {
    pmap_id: source.pmap_id,
    regions: source.regions,
    user_pmapv_id: source.user_pmapv_id
  };

  if (typeof source.ordered === 'number') payload.ordered = source.ordered;
  if (typeof source.ordered === 'boolean') payload.ordered = source.ordered ? 1 : 0;
  return payload;
}

function jsonText(value: unknown): string {
  return JSON.stringify(value, null, 2);
}

function makeId(): string {
  if (globalThis.crypto && 'randomUUID' in globalThis.crypto) {
    return globalThis.crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function App() {
  const [data, setData] = useState<AppData>(initialData);
  const [activeTab, setActiveTab] = useState<TabKey>('dashboard');
  const [busyAction, setBusyAction] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const [rooms, setRooms] = useState<RoomCommand[]>(loadRooms);

  const snapshot = useMemo(() => normalizeSnapshot(data), [data]);
  const preferences = useMemo(() => normalizePreferences(data), [data]);
  const schedule = useMemo(() => normalizeSchedule(data.state) ?? normalizeSchedule(data.schedule), [data.schedule, data.state]);
  const robotName = preferences.name ?? snapshot.name ?? 'Roomba';

  const refresh = useCallback(async () => {
    setData((current) => ({ ...current, fetchState: current.fetchState === 'offline' ? 'checking' : current.fetchState }));

    const [config, version, protocol, capabilities] = await Promise.allSettled([
      apiGet<JsonObject>('/web980/config'),
      apiGet<JsonObject>('/api/info/version'),
      apiGet<JsonObject>('/api/info/protocol'),
      apiGet<JsonObject>('/api/info/capabilities')
    ]);

    const capabilitiesValue = valueOf(capabilities);
    const stateSupported = isRecord(capabilitiesValue) ? capabilitiesValue.state === true : true;
    const stateRequest = stateSupported ? apiGet('/api/local/info/state') : Promise.resolve(undefined);

    const [mission, state, wireless] = await Promise.allSettled([
      apiGet('/api/local/info/mission'),
      stateRequest,
      apiGet('/api/local/info/wireless')
    ]);

    const failures = [version, protocol, capabilities, mission]
      .map(errorOf)
      .filter((message): message is string => Boolean(message));
    const online = [version, protocol, capabilities, mission]
      .some((result) => result.status === 'fulfilled');

    setData((current) => ({
      ...current,
      capabilities: valueOf(capabilities) ?? current.capabilities,
      config: valueOf(config) ?? current.config,
      error: failures[0],
      fetchState: online ? (failures.length ? 'degraded' : 'online') : 'offline',
      lastUpdated: new Date().toISOString(),
      mission: valueOf(mission) ?? current.mission,
      protocol: valueOf(protocol) ?? current.protocol,
      state: valueOf(state) ?? current.state,
      version: valueOf(version) ?? current.version,
      wireless: valueOf(wireless) ?? current.wireless
    }));
  }, []);

  const loadSlowDetails = useCallback(async () => {
    setNotice(undefined);
    setBusyAction('slow-details');
    try {
      const [preferencesResult, scheduleResult, sys] = await Promise.allSettled([
        apiGet('/api/local/config/preferences'),
        apiGet('/api/local/config/week'),
        apiGet('/api/local/info/sys')
      ]);

      const failures = [preferencesResult, scheduleResult, sys]
        .map(errorOf)
        .filter((message): message is string => Boolean(message));

      setData((current) => ({
        ...current,
        preferences: valueOf(preferencesResult) ?? current.preferences,
        schedule: valueOf(scheduleResult) ?? current.schedule,
        sys: valueOf(sys) ?? current.sys
      }));

      setNotice(failures[0] ?? 'Slow diagnostics loaded');
    } finally {
      setBusyAction(undefined);
    }
  }, []);

  useEffect(() => {
    let polling = false;
    async function poll(): Promise<void> {
      if (polling) return;
      polling = true;
      try {
        await refresh();
      } finally {
        polling = false;
      }
    }

    void poll();
    const timer = window.setInterval(() => void poll(), 7000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  useEffect(() => {
    saveRooms(rooms);
  }, [rooms]);

  async function runAction(action: ActionItem): Promise<void> {
    setBusyAction(action.key);
    setNotice(undefined);
    try {
      await apiGet(action.path);
      setNotice(`${action.label} sent`);
      await refresh();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : String(error));
    } finally {
      setBusyAction(undefined);
    }
  }

  async function setPreference(path: string, label: string): Promise<void> {
    setBusyAction(path);
    setNotice(undefined);
    try {
      await apiPost(path, {});
      setNotice(`${label} saved`);
      await refresh();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : String(error));
    } finally {
      setBusyAction(undefined);
    }
  }

  async function saveSchedule(nextSchedule: WeekSchedule): Promise<boolean> {
    setBusyAction('schedule');
    setNotice(undefined);
    try {
      await apiPost('/api/local/config/week', nextSchedule);
      setNotice('Schedule saved');
      await refresh();
      return true;
    } catch (error) {
      setNotice(error instanceof Error ? error.message : String(error));
      return false;
    } finally {
      setBusyAction(undefined);
    }
  }

  async function runRoom(room: RoomCommand): Promise<void> {
    setBusyAction(room.id);
    setNotice(undefined);
    try {
      await apiPost('/api/local/action/cleanRoom', room.payload);
      setNotice(`${room.name} sent`);
      await refresh();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : String(error));
    } finally {
      setBusyAction(undefined);
    }
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div>
          <p className="eyebrow">web980</p>
          <h1>{robotName}</h1>
        </div>
        <div className="topbar-actions">
          <StatusPill state={data.fetchState} />
          <button className="icon-button" type="button" onClick={() => void refresh()} aria-label="Refresh">
            <RefreshCw size={18} />
          </button>
        </div>
      </header>

      <main className="workspace">
        <section className="command-bar" aria-label="Robot actions">
          {actions.map((action) => {
            const Icon = action.icon;
            return (
              <button
                className={`command-button ${action.tone ?? ''}`}
                disabled={Boolean(busyAction)}
                key={action.key}
                type="button"
                onClick={() => void runAction(action)}
              >
                <Icon size={20} />
                <span>{busyAction === action.key ? 'Sending' : action.label}</span>
              </button>
            );
          })}
        </section>

        {notice ? (
          <div className="notice" role="status">
            {notice}
          </div>
        ) : null}

        {data.error ? (
          <div className="notice warning" role="status">
            {data.error}
          </div>
        ) : null}

        <nav className="tabs" aria-label="Views">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                aria-current={activeTab === tab.key ? 'page' : undefined}
                className="tab-button"
                aria-label={tab.label}
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
              >
                <Icon size={18} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>

        {activeTab === 'dashboard' ? (
          <Dashboard data={data} snapshot={snapshot} />
        ) : null}

        {activeTab === 'rooms' ? (
          <RoomsPanel
            busyAction={busyAction}
            lastCommand={snapshot.lastCommand}
            rooms={rooms}
            onRoomsChange={setRooms}
            onRunRoom={(room) => void runRoom(room)}
          />
        ) : null}

        {activeTab === 'schedule' ? (
          <SchedulePanel
            busy={busyAction === 'schedule'}
            schedule={schedule}
            onSave={saveSchedule}
          />
        ) : null}

        {activeTab === 'settings' ? (
          <PreferencesPanel
            busyAction={busyAction}
            preferences={preferences}
            onSetPreference={(path, label) => void setPreference(path, label)}
          />
        ) : null}

        {activeTab === 'diagnostics' ? (
          <DiagnosticsPanel busy={busyAction === 'slow-details'} data={data} onLoadSlowDetails={() => void loadSlowDetails()} />
        ) : null}
      </main>
    </div>
  );
}

function StatusPill({ state }: { state: FetchState }) {
  const label = state === 'checking' ? 'Checking' : state === 'online' ? 'Online' : state === 'degraded' ? 'Partial' : 'Offline';
  return <span className={`status-pill ${state}`}>{label}</span>;
}

function Dashboard({ data, snapshot }: { data: AppData; snapshot: RobotSnapshot }) {
  return (
    <div className="dashboard-grid">
      <section className="panel hero-panel">
        <div className="section-heading">
          <div>
            <p className="eyebrow">Mission</p>
            <h2>{labelize(snapshot.phase)}</h2>
          </div>
          <span className="muted">Updated {formatDateTime(data.lastUpdated)}</span>
        </div>
        <div className="metric-grid">
          <Metric icon={Battery} label="Battery" value={snapshot.battery === undefined ? 'Unknown' : `${snapshot.battery}%`} />
          <Metric icon={Power} label="Cycle" value={labelize(snapshot.cycle)} />
          <Metric icon={Trash2} label="Bin" value={snapshot.binFull ? 'Full' : snapshot.binPresent === false ? 'Missing' : 'Ready'} />
          <Metric icon={Wifi} label="Wi-Fi" value={snapshot.rssi === undefined ? 'Unknown' : `${snapshot.rssi} dBm`} />
          <Metric icon={Gauge} label="Area" value={snapshot.sqft === undefined ? 'Unknown' : `${snapshot.sqft} sq ft`} />
          <Metric icon={ClipboardList} label="Mission" value={snapshot.missionNumber === undefined ? 'Unknown' : `#${snapshot.missionNumber}`} />
        </div>
      </section>

      <MapPanel pose={snapshot.pose} phase={snapshot.phase} />

      <section className="panel">
        <div className="section-heading compact">
          <h2>Run State</h2>
        </div>
        <dl className="detail-list">
          <div>
            <dt>Initiator</dt>
            <dd>{snapshot.initiator ?? 'Unknown'}</dd>
          </div>
          <div>
            <dt>Mission minutes</dt>
            <dd>{snapshot.missionMinutes ?? 'Unknown'}</dd>
          </div>
          <div>
            <dt>Recharge minutes</dt>
            <dd>{snapshot.rechargeMinutes ?? 'Unknown'}</dd>
          </div>
          <div>
            <dt>Error</dt>
            <dd>{snapshot.error ?? 0}</dd>
          </div>
          <div>
            <dt>Not ready</dt>
            <dd>{snapshot.notReady ?? 0}</dd>
          </div>
          <div>
            <dt>Position</dt>
            <dd>{formatPose(snapshot.pose)}</dd>
          </div>
        </dl>
      </section>
    </div>
  );
}

function Metric({ icon: Icon, label, value }: { icon: LucideIcon; label: string; value: string }) {
  return (
    <div className="metric">
      <Icon size={19} />
      <div>
        <span>{label}</span>
        <strong>{value}</strong>
      </div>
    </div>
  );
}

function formatPose(pose?: Pose): string {
  const x = pose?.point?.x;
  const y = pose?.point?.y;
  const thetaValue = pose?.theta;
  if (x === undefined || y === undefined) return 'Unavailable';
  const theta = thetaValue === undefined ? '?' : Math.round(thetaValue);
  return `${Math.round(x)}, ${Math.round(y)} @ ${theta} deg`;
}

function MapPanel({ phase, pose }: { phase?: string; pose?: Pose }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [points, setPoints] = useState<Array<{ x: number; y: number; theta?: number; phase?: string }>>([]);

  useEffect(() => {
    const x = pose?.point?.x;
    const y = pose?.point?.y;
    const theta = pose?.theta;
    if (x === undefined || y === undefined) return;
    setPoints((current) => {
      const previous = current[current.length - 1];
      if (previous && previous.x === x && previous.y === y && previous.theta === theta) return current;
      return [...current.slice(-399), { x, y, theta, phase }];
    });
  }, [phase, pose]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext('2d');
    if (!context) return;

    const width = canvas.width;
    const height = canvas.height;
    context.clearRect(0, 0, width, height);
    context.fillStyle = '#f9faf7';
    context.fillRect(0, 0, width, height);
    context.strokeStyle = '#d9ded2';
    context.lineWidth = 1;
    for (let x = 0; x <= width; x += 48) {
      context.beginPath();
      context.moveTo(x, 0);
      context.lineTo(x, height);
      context.stroke();
    }
    for (let y = 0; y <= height; y += 48) {
      context.beginPath();
      context.moveTo(0, y);
      context.lineTo(width, y);
      context.stroke();
    }

    if (points.length === 0) {
      context.fillStyle = '#66736b';
      context.font = '14px system-ui, sans-serif';
      context.fillText('Waiting for pose data', 24, 34);
      return;
    }

    const xs = points.map((point) => point.x);
    const ys = points.map((point) => point.y);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    const spanX = Math.max(1, maxX - minX);
    const spanY = Math.max(1, maxY - minY);
    const padding = 44;
    const scale = Math.min((width - padding * 2) / spanX, (height - padding * 2) / spanY, 1.6);
    const project = (point: { x: number; y: number }) => ({
      x: padding + (point.x - minX) * scale,
      y: height - padding - (point.y - minY) * scale
    });

    context.strokeStyle = '#167c5c';
    context.lineWidth = 3;
    context.lineJoin = 'round';
    context.lineCap = 'round';
    context.beginPath();
    points.forEach((point, index) => {
      const projected = project(point);
      if (index === 0) context.moveTo(projected.x, projected.y);
      else context.lineTo(projected.x, projected.y);
    });
    context.stroke();

    const latest = points[points.length - 1];
    if (!latest) return;
    const projected = project(latest);
    context.fillStyle = '#d9673f';
    context.strokeStyle = '#7e2f1e';
    context.lineWidth = 2;
    context.beginPath();
    context.arc(projected.x, projected.y, 10, 0, Math.PI * 2);
    context.fill();
    context.stroke();

    if (latest.theta !== undefined) {
      const angle = (latest.theta - 90) * (Math.PI / 180);
      context.beginPath();
      context.moveTo(projected.x, projected.y);
      context.lineTo(projected.x + Math.cos(angle) * 19, projected.y + Math.sin(angle) * 19);
      context.stroke();
    }
  }, [points]);

  return (
    <section className="panel map-panel">
      <div className="section-heading compact">
        <h2>Map Trail</h2>
        <button className="text-button" type="button" onClick={() => setPoints([])}>
          <X size={16} />
          <span>Clear</span>
        </button>
      </div>
      <canvas ref={canvasRef} width={720} height={420} />
    </section>
  );
}

function PreferencesPanel({
  busyAction,
  onSetPreference,
  preferences
}: {
  busyAction?: string;
  onSetPreference: (path: string, label: string) => void;
  preferences: Preferences;
}) {
  return (
    <section className="panel">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Robot Settings</p>
          <h2>Cleaning Preferences</h2>
        </div>
      </div>

      <div className="setting-grid">
        <SettingGroup title="Carpet Boost">
          <SegmentButton
            active={preferences.carpetBoost === 'auto'}
            busy={busyAction === '/api/local/config/carpetBoost/auto'}
            label="Auto"
            onClick={() => onSetPreference('/api/local/config/carpetBoost/auto', 'Carpet Boost Auto')}
          />
          <SegmentButton
            active={preferences.carpetBoost === 'performance'}
            busy={busyAction === '/api/local/config/carpetBoost/performance'}
            label="Performance"
            onClick={() => onSetPreference('/api/local/config/carpetBoost/performance', 'Carpet Boost Performance')}
          />
          <SegmentButton
            active={preferences.carpetBoost === 'eco'}
            busy={busyAction === '/api/local/config/carpetBoost/eco'}
            label="Eco"
            onClick={() => onSetPreference('/api/local/config/carpetBoost/eco', 'Carpet Boost Eco')}
          />
        </SettingGroup>

        <SettingGroup title="Cleaning Passes">
          <SegmentButton
            active={preferences.cleaningPasses === 'auto'}
            busy={busyAction === '/api/local/config/cleaningPasses/auto'}
            label="Auto"
            onClick={() => onSetPreference('/api/local/config/cleaningPasses/auto', 'Cleaning Passes Auto')}
          />
          <SegmentButton
            active={preferences.cleaningPasses === 'one'}
            busy={busyAction === '/api/local/config/cleaningPasses/one'}
            label="One"
            onClick={() => onSetPreference('/api/local/config/cleaningPasses/one', 'Cleaning Passes One')}
          />
          <SegmentButton
            active={preferences.cleaningPasses === 'two'}
            busy={busyAction === '/api/local/config/cleaningPasses/two'}
            label="Two"
            onClick={() => onSetPreference('/api/local/config/cleaningPasses/two', 'Cleaning Passes Two')}
          />
        </SettingGroup>

        <SettingGroup title="Edge Clean">
          <SegmentButton
            active={preferences.edgeClean === true}
            busy={busyAction === '/api/local/config/edgeClean/on'}
            label="On"
            onClick={() => onSetPreference('/api/local/config/edgeClean/on', 'Edge Clean On')}
          />
          <SegmentButton
            active={preferences.edgeClean === false}
            busy={busyAction === '/api/local/config/edgeClean/off'}
            label="Off"
            onClick={() => onSetPreference('/api/local/config/edgeClean/off', 'Edge Clean Off')}
          />
        </SettingGroup>

        <SettingGroup title="Full Bin">
          <SegmentButton
            active={preferences.alwaysFinish === true}
            busy={busyAction === '/api/local/config/alwaysFinish/on'}
            label="Keep Cleaning"
            onClick={() => onSetPreference('/api/local/config/alwaysFinish/on', 'Keep Cleaning When Full')}
          />
          <SegmentButton
            active={preferences.alwaysFinish === false}
            busy={busyAction === '/api/local/config/alwaysFinish/off'}
            label="Pause"
            onClick={() => onSetPreference('/api/local/config/alwaysFinish/off', 'Pause When Full')}
          />
        </SettingGroup>
      </div>
    </section>
  );
}

function SettingGroup({ children, title }: { children: ReactNode; title: string }) {
  return (
    <div className="setting-group">
      <h3>{title}</h3>
      <div className="segmented">
        {children}
      </div>
    </div>
  );
}

function SegmentButton({
  active,
  busy,
  label,
  onClick
}: {
  active: boolean;
  busy: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button className="segment-button" data-active={active} disabled={busy} type="button" onClick={onClick}>
      {busy ? 'Saving' : label}
    </button>
  );
}

function SchedulePanel({
  busy,
  onSave,
  schedule
}: {
  busy: boolean;
  onSave: (schedule: WeekSchedule) => Promise<boolean>;
  schedule?: WeekSchedule;
}) {
  const [draft, setDraft] = useState<WeekSchedule>(schedule ?? createDefaultSchedule());

  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    if (schedule && !dirty) setDraft(schedule);
  }, [schedule, dirty]);

  async function save(): Promise<void> {
    if (await onSave(draft)) setDirty(false);
  }

  function updateDay(index: number, next: Partial<{ enabled: boolean; time: string }>): void {
    setDirty(true);
    setDraft((current) => {
      const cycle = [...current.cycle];
      const h = [...current.h];
      const m = [...current.m];

      if (next.enabled !== undefined) {
        cycle[index] = next.enabled ? 'start' : 'none';
      }

      if (next.time) {
        const [hour, minute] = next.time.split(':').map((part) => Number.parseInt(part, 10));
        h[index] = Number.isFinite(hour) ? hour ?? 0 : 0;
        m[index] = Number.isFinite(minute) ? minute ?? 0 : 0;
      }

      return { cycle, h, m };
    });
  }

  return (
    <section className="panel">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Robot Settings</p>
          <h2>Weekly Schedule</h2>
        </div>
        <button className="text-button primary" disabled={busy} type="button" onClick={() => void save()}>
          <Save size={16} />
          <span>{busy ? 'Saving' : 'Save'}</span>
        </button>
      </div>

      <div className="schedule-list">
        {dayLabels.map((day, index) => {
          const enabled = draft.cycle[index] === 'start';
          const hour = String(draft.h[index] ?? 0).padStart(2, '0');
          const minute = String(draft.m[index] ?? 0).padStart(2, '0');
          return (
            <label className="schedule-row" key={day}>
              <span className="day-name">{day}</span>
              <input
                checked={enabled}
                type="checkbox"
                onChange={(event) => updateDay(index, { enabled: event.target.checked })}
              />
              <input
                aria-label={`${day} time`}
                disabled={!enabled}
                type="time"
                value={`${hour}:${minute}`}
                onChange={(event) => updateDay(index, { time: event.target.value })}
              />
            </label>
          );
        })}
      </div>
    </section>
  );
}

function RoomsPanel({
  busyAction,
  lastCommand,
  onRoomsChange,
  onRunRoom,
  rooms
}: {
  busyAction?: string;
  lastCommand?: JsonObject;
  onRoomsChange: (rooms: RoomCommand[]) => void;
  onRunRoom: (room: RoomCommand) => void;
  rooms: RoomCommand[];
}) {
  const [name, setName] = useState('');
  const [payloadText, setPayloadText] = useState('');
  const [error, setError] = useState<string>();
  const lastPayload = useMemo(() => extractRoomPayload(lastCommand), [lastCommand]);

  function useLastCommand(): void {
    if (!lastPayload) {
      setError('No room payload found in lastCommand');
      return;
    }
    setPayloadText(jsonText(lastPayload));
    if (!name) {
      const firstRegion = Array.isArray(lastPayload.regions) && isRecord(lastPayload.regions[0])
        ? lastPayload.regions[0]
        : undefined;
      setName(typeof firstRegion?.region_name === 'string' ? firstRegion.region_name : 'Saved Room');
    }
    setError(undefined);
  }

  function saveRoom(): void {
    setError(undefined);
    let parsed: unknown;
    try {
      parsed = JSON.parse(payloadText);
    } catch {
      setError('Room payload must be valid JSON');
      return;
    }

    if (!isRecord(parsed) || typeof parsed.pmap_id !== 'string' || typeof parsed.user_pmapv_id !== 'string' || !Array.isArray(parsed.regions)) {
      setError('Payload needs pmap_id, user_pmapv_id, and regions');
      return;
    }

    const room: RoomCommand = {
      id: makeId(),
      name: name.trim() || 'Saved Room',
      payload: parsed,
      updatedAt: new Date().toISOString()
    };
    onRoomsChange([room, ...rooms]);
    setName('');
    setPayloadText('');
  }

  return (
    <div className="rooms-grid">
      <section className="panel">
        <div className="section-heading">
          <div>
            <p className="eyebrow">Smart Map</p>
            <h2>Room Commands</h2>
          </div>
        </div>
        <div className="room-form">
          <label>
            <span>Name</span>
            <input value={name} onChange={(event) => setName(event.target.value)} />
          </label>
          <label>
            <span>cleanRoom JSON</span>
            <textarea value={payloadText} rows={10} onChange={(event) => setPayloadText(event.target.value)} />
          </label>
          {error ? <div className="inline-error">{error}</div> : null}
          <div className="form-actions">
            <button className="text-button" type="button" onClick={useLastCommand}>
              <ClipboardList size={16} />
              <span>Load lastCommand</span>
            </button>
            <button className="text-button primary" type="button" onClick={saveRoom}>
              <Plus size={16} />
              <span>Add</span>
            </button>
          </div>
        </div>
      </section>

      <section className="panel">
        <div className="section-heading compact">
          <h2>Saved</h2>
        </div>
        <div className="room-list">
          {rooms.length === 0 ? (
            <p className="empty-state">No saved room commands.</p>
          ) : rooms.map((room) => (
            <div className="room-row" key={room.id}>
              <div>
                <strong>{room.name}</strong>
                <span>{room.payload.regions && Array.isArray(room.payload.regions) ? `${room.payload.regions.length} region(s)` : 'Custom payload'}</span>
              </div>
              <div className="row-actions">
                <button className="icon-button" disabled={Boolean(busyAction)} type="button" onClick={() => onRunRoom(room)} aria-label={`Run ${room.name}`}>
                  {busyAction === room.id ? <RefreshCw size={17} /> : <Play size={17} />}
                </button>
                <button className="icon-button danger" type="button" onClick={() => onRoomsChange(rooms.filter((item) => item.id !== room.id))} aria-label={`Delete ${room.name}`}>
                  <Trash2 size={17} />
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

function DiagnosticsPanel({
  busy,
  data,
  onLoadSlowDetails
}: {
  busy: boolean;
  data: AppData;
  onLoadSlowDetails: () => void;
}) {
  const entries: Array<[string, unknown]> = [
    ['web980', data.config],
    ['version', data.version],
    ['protocol', data.protocol],
    ['capabilities', data.capabilities],
    ['mission', data.mission],
    ['state', data.state],
    ['preferences', data.preferences],
    ['schedule', data.schedule],
    ['wireless', data.wireless],
    ['sys', data.sys]
  ];

  return (
    <section className="panel">
      <div className="section-heading">
        <div>
          <p className="eyebrow">rest980</p>
          <h2>Diagnostics</h2>
        </div>
        <button className="text-button" disabled={busy} type="button" onClick={onLoadSlowDetails}>
          <RefreshCw size={16} />
          <span>{busy ? 'Loading' : 'Load slow details'}</span>
        </button>
      </div>
      <div className="diagnostics-list">
        {entries.map(([label, value]) => (
          <details key={label} open={label === 'capabilities' || label === 'version'}>
            <summary>{label}</summary>
            <pre>{jsonText(value ?? null)}</pre>
          </details>
        ))}
      </div>
    </section>
  );
}

export default App;
