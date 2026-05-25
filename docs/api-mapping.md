# rest980 API Mapping

web980 intentionally stays thin. It serves the static browser app and proxies
`/api/*` to the configured `REST980_URL`.

## Info

| UI area | rest980 endpoint | Notes |
| --- | --- | --- |
| Version | `GET /api/info/version` | rest980, dorita980, Node, firmware. |
| Transport | `GET /api/info/protocol` | Local protocol, keep-alive, robot IP. |
| Capability gates | `GET /api/info/capabilities` | Detects firmware 2 state support. |

## Actions

| UI command | rest980 endpoint |
| --- | --- |
| Clean | `GET /api/local/action/start` |
| Pause | `GET /api/local/action/pause` |
| Resume | `GET /api/local/action/resume` |
| Dock | `GET /api/local/action/dock` |
| Stop | `GET /api/local/action/stop` |
| Clean room/zone | `POST /api/local/action/cleanRoom` |

`cleanRoom` payloads are passed through unchanged. A typical payload is:

```json
{
  "ordered": 1,
  "pmap_id": "ABCDEFG123456FGKS789",
  "regions": [
    {
      "region_id": "5",
      "region_name": "Hallway",
      "region_type": "hallway",
      "type": "rid"
    }
  ],
  "user_pmapv_id": "190917T20125Z"
}
```

## Live Data

| UI area | rest980 endpoint | Notes |
| --- | --- | --- |
| Mission phase, cycle, battery, bin | `GET /api/local/info/mission` | Works for core status. |
| Pose, lastCommand, full state | `GET /api/local/info/state` | Firmware 2 only. Used for map trail and room-command capture. |
| Wi-Fi | `GET /api/local/info/wireless` | Signal details are also often present in state. |
| System | `GET /api/local/info/sys` | Firmware, SKU, bin/audio fields. |

## Configuration

| UI area | rest980 endpoint | Notes |
| --- | --- | --- |
| Read preferences | `GET /api/local/info/state` primarily, `GET /api/local/config/preferences` manually in diagnostics | Firmware 2 `preferences` can wait for MQTT fields and hang; state usually has the same booleans. |
| Carpet Boost | `POST /api/local/config/carpetBoost/auto` | Also `performance` and `eco`. |
| Edge Clean | `POST /api/local/config/edgeClean/on` | Also `off`. |
| Cleaning Passes | `POST /api/local/config/cleaningPasses/auto` | Also `one` and `two`. |
| Full-bin behavior | `POST /api/local/config/alwaysFinish/on` | `on` means keep cleaning; `off` means pause when full. |
| Read schedule | `GET /api/local/info/state` primarily, `GET /api/local/config/week` manually in diagnostics | Seven arrays: `cycle`, `h`, `m`; index 0 is Sunday. Firmware 2 `week` can wait for MQTT fields and hang. |
| Write schedule | `POST /api/local/config/week` | Sends the same seven-array shape. |

## Deliberately Out Of Scope

These iRobot app features are visible in the official app but are not exposed as
stable local rest980 endpoints:

- Smart Map creation and editing.
- Room divider editing and room label sync.
- Keep Out Zones and No Mop Zones.
- iRobot account setup, firmware update, and cloud integrations.
- Native iRobot favorites/routine sync.
- Clean Map report history.
