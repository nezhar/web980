# web980

web980 is a browser UI for a Roomba controlled through an existing
[rest980](https://github.com/koalazak/rest980) service. It does not store the
Roomba BLID/password and does not talk to the robot directly. The only runtime
mapping is browser UI -> web980 proxy -> rest980 REST endpoints.

## Current UI Coverage

- Clean, pause, resume, dock, and stop.
- Live mission status, battery, bin, Wi-Fi signal, and run details.
- Live map trail when `rest980` exposes pose data. Firmware 3 robots such as the i7
  may not report their position locally, so the trail can stay empty.
- Cleaning preferences: carpet boost, cleaning passes, edge clean, and full-bin behavior.
- Weekly start schedule.
- Saved room or zone commands using `cleanRoom` JSON payloads.
- Raw diagnostics for version, protocol, capabilities, mission, state, and wireless, with manual loading for slower `preferences`, `week`, and `sys` endpoints.

Smart Map editing, Keep Out Zones, account setup, firmware updates, cloud-only
history, and iRobot favorites syncing are not implemented because rest980 does
not expose stable local REST endpoints for those app features.

## Run Locally

Install dependencies and run the dev server:

```sh
npm install
REST980_URL=http://192.168.1.110:3000 npm run dev -- --host 0.0.0.0
```

Open `http://<this-machine-ip>:5173` from desktop or phone. `REST980_URL`
should point at the running rest980 service.

Build and run the production server:

```sh
npm run build
REST980_URL=http://192.168.1.110:3000 PORT=8080 npm start
```

## Container

Releases are published as `ghcr.io/nezhar/web980`. To build the image yourself:

```sh
docker build -t web980:latest .
```

Run it next to an already-running rest980 container named `rest980`:

```sh
docker network create roomba
docker network connect roomba rest980
docker run --rm --name web980 \
  --network roomba \
  -p 8080:8080 \
  -e REST980_URL=http://rest980:3000 \
  web980:latest
```

Then open `http://<docker-host-ip>:8080`.

You can also run both services with Compose:

```sh
BLID=your_blid PASSWORD=your_roomba_password ROBOT_IP=192.168.1.50 docker compose up --build
```

The Compose file uses `koalazak/rest980` for the credential-holding container
and `web980` for the UI. rest980 is only published on `127.0.0.1`.

## Security

Neither web980 nor rest980 has authentication: anyone who can reach the port
can control the robot. Keep web980 on a trusted network, or put it behind a
reverse proxy with a login. Do not expose it to the internet.

## Configuration

| Variable | Default | Description |
| --- | --- | --- |
| `PORT` | `8080` | web980 HTTP port inside the container/process. |
| `REST980_URL` | `http://127.0.0.1:3000` locally, `http://rest980:3000` in the Dockerfile | Base URL for the rest980 service as seen from the web980 process/container. |
| `REQUEST_TIMEOUT_MS` | `15000` | Proxy timeout for calls to rest980. |

Do not open `http://0.0.0.0:8080` in a browser. `0.0.0.0` is only the bind
address a server listens on. Open `http://127.0.0.1:8080` on the same machine,
or `http://<machine-lan-ip>:8080` from a phone.

If `http://127.0.0.1:3000/api/info/version` works directly but
`http://127.0.0.1:8080/api/info/version` hangs or returns `502`, check
`http://127.0.0.1:8080/web980/config`. The `rest980Url` shown there must be
reachable from web980 itself:

- local `npm start`: use `REST980_URL=http://127.0.0.1:3000`
- Docker Compose same network: use `REST980_URL=http://rest980:3000`
- web980 container reaching rest980 published on the host: use
  `REST980_URL=http://host.docker.internal:3000` where supported

Some rest980 local endpoints are naturally slower on firmware 2. In dorita980,
`/api/local/config/preferences`, `/api/local/config/week`, and
`/api/local/info/sys` wait for specific MQTT state fields from the robot. On
some robots those fields are not emitted promptly, so the HTTP request can stay
pending even though `/api/info/version` and `/api/info/capabilities` are fast.
web980 therefore derives the normal settings and schedule UI from
`/api/local/info/state` when available and only loads those slower endpoints
from the diagnostics view when requested.

## Room Commands

For Roomba i7 room-specific cleaning, rest980 needs the `cleanRoom` body with
`pmap_id`, `user_pmapv_id`, and `regions`. The upstream rest980/dorita980 docs
recommend starting a room clean once in the iRobot app, then reading the
firmware 2 `state.lastCommand` payload. In web980, open `Details`, verify
`state.lastCommand`, then use `Rooms -> Load lastCommand` and save it locally in
the browser.

Saved room commands are kept in browser `localStorage`, not on the server.

## Source Analysis

- rest980 exposes `/api/info/*`, `/api/local/action/*`, `/api/local/info/*`,
  and `/api/local/config/*` endpoints:
  https://github.com/koalazak/rest980
- dorita980 local firmware 2 maps commands to MQTT topics and exposes robot
  state, mission data, preferences, schedule, and `cleanRoom(args)`:
  https://github.com/koalazak/dorita980
- iRobot documents Smart Maps, directed room cleaning, zones, schedules, and
  app-level routines here:
  https://support.irobot.ca/articles/en_US/Knowledge/64102
- iRobot documents cleaning preferences and bin-full behavior here:
  https://support.irobot.co.uk/articles/en_US/Knowledge/10215 and
  https://support.irobot.ca/articles/en_US/Knowledge/30568

## License

[MIT](LICENSE)
