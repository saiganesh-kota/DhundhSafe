# 🌫️ DhundhSafe — Two views. One safe road.

**A two-player, real-time winter-fog highway drill that runs in the browser, plus a live fog app. Originally built on AWS for the hackathon; now live free on Cloudflare.**

**▶ Try it live:** https://dhundhsafe.saiganesh-kota.workers.dev — tap *Practice solo*, or *Start a drill* and invite a partner.

**Demo video:** https://youtu.be/3mfDzB56k0E

![DhundhSafe landing page](docs/screenshots/01-landing.png)

## The problem

Every December and January, dense fog on Indian highways drops visibility to about 20 metres. A driver sees only the brake lights directly ahead, and sees them too late. One sudden brake becomes a multi-vehicle pileup. A truck stopped 200 m ahead is invisible until it is too late, and nobody has a shared picture of the road.

Fog-safety advice is passive: posters, forwarded tips, a checklist. It never rehearses the part that matters, which is two people in different positions deciding together under time pressure: the driver inside the fog, and the person in traffic control who can see the whole road.

## What it does

DhundhSafe has two parts that feed each other.

**1. A two-player 3D drill (the training)**

- The **driver** drives inside thick fog with a 20 m view. They start frozen and cannot move until the warden approves.
- The **warden** watches the whole highway from above. They **Observe** the road, **Verify** the risk, and either **keep the route** or **reroute** around a blocked stretch. Only then is the driver released with the map and route.
- The warden then guides with **speed limits, warnings and a convoy** while the driver works through 7 safety tasks, from hazard lights to a safe stay at the dhaba.
- Neither role can finish the drill alone. The drill is scored and graded at the end.

**2. A live fog app (the real tool)**

- A **fog dashboard** with visibility, risk level, safe speed and following gap for each highway stretch.
- **Driver reports** that are marked **Verified** or **Unverified**, so unchecked reports never change the risk level.
- A **safe departure planner**: WAIT, CONVOY ONLY or GO WITH CARE, using the real road route and live weather for any two places in India.
- **Fog-alert signup** and a driver checklist. (Alert email is not configured on the current free Cloudflare server — see Honest limits.)

**They are linked.** A verified severe report becomes a hazard on the matching leg of the drill route. The warden has to deal with it.

## Who it's for

Traffic-control and highway-patrol trainees, bus and truck driver training, driving schools, and families planning a winter road trip. It is built to train the **coordinator** role, which most driver training skips.

## How it works

1. The driver taps *Start a drill* and shares the room code or link. The warden joins with the code.
2. The driver is **on hold**: no movement, no map, no route. The drill clock does not run while they wait.
3. The warden presses **Observe**. The top-down map marks hazards with red and amber strips, and a leg-by-leg list shows each stretch as Clear, Caution or Blocked.
4. The warden presses **Verify**. If a verified hazard is on the route, *Approve* stays locked until the warden presses **Reroute**. In the Reports tab, the warden can also verify or reject driver reports.
5. The warden approves. The driver is released with the map and route, and the 7 tasks begin.
6. If the driver is still in the fog zone after 75 seconds, the original AWS version's Step Functions timer notified the patrol and fog-alert email subscribers (not part of the free Cloudflare deployment).
7. The debrief shows the grade and score: tasks 55 + safety 35 + time 10.

Live updates between the two players go over WebSockets — Cloudflare Durable Objects in the current live deployment, API Gateway in the original AWS version. On one device, two browser tabs sync locally with no server needed.

## Screenshots

**Live fog app: dashboard, verified and unverified driver reports, departure planner**

![Live fog app](docs/screenshots/03-live-fog-app.png)

**The 3D fog highway**

![3D drill](docs/screenshots/02-drill-3d.png)

**Driver view: 9 m visibility, tasks and next action**

![Driver view](docs/screenshots/04-driver-view.png)

**Warden view: hazards by leg, Reroute, then Approve**

![Warden view](docs/screenshots/06-warden-view.png)

**Debrief: grade, score and safety record**

![Debrief](docs/screenshots/05-debrief.png)

## Live deployment (current)

The live site runs free on **Cloudflare Workers + Durable Objects** — one Worker serves the app, the API and the driver/warden WebSocket relay, with one Durable Object per room. Code is in [`cloudflare/`](cloudflare/), deploy notes in [`cloudflare/README-DEPLOY.md`](cloudflare/README-DEPLOY.md).

Fog sensor readings are **simulated** (labelled in the app); real route geometry and weather come from OpenStreetMap/OSRM and Open-Meteo. Alert email is **not configured** on this free server.

## Original hackathon architecture (AWS)

DhundhSafe was built for the WeMakeDevs AWS Winter Hackathon on the AWS stack below. That deployment is legacy now; the table and diagram describe the original design.

| Service | Job in DhundhSafe |
|---|---|
| Amplify Hosting | Public HTTPS site |
| API Gateway (HTTP) + Lambda | Dashboard, reports, report verification, route planner, alerts, rooms |
| API Gateway (WebSocket) + Lambda | One live road: driver state, warden controls and reroute |
| DynamoDB | Rooms, driver reports, alert signups and live connections, with atomic conditional writes |
| Step Functions | The 75-second escalation timer |
| SNS + SES | Fog-alert email and a separate patrol topic |
| EventBridge | Weekly fog-safety reminder |
| CloudWatch + X-Ray | API error alarm and request tracing |

```mermaid
flowchart LR
  Driver[Driver browser] --> Amplify[Amplify Hosting]
  Warden[Warden browser] --> Amplify
  Driver --> HTTP[API Gateway HTTP]
  Warden --> HTTP
  Driver <--> WS[API Gateway WebSocket]
  Warden <--> WS
  HTTP --> Api[Lambda API]
  Api --> DDB[(DynamoDB)]
  WS --> Rt[Lambda realtime]
  Rt --> DDB
  Api --> SFN[Step Functions 75 s timer]
  SFN --> Esc[Lambda escalation]
  Esc --> SNS[SNS patrol and fog alerts]
  Api --> SES[SES email]
  EB[EventBridge weekly] --> Rem[Lambda reminder]
  Rem --> SNS
```

One SAM template (`aws/template.yaml`), four Lambda functions on Node.js 22, region `us-east-1`.

## Tech stack

- **Frontend:** vanilla JavaScript, Three.js for the 3D drill, plain CSS. No build step.
- **Backend (live):** Cloudflare Workers + Durable Objects (`cloudflare/`). **Backend (original):** Node.js 22 on AWS Lambda, deployed with AWS SAM and a one-command PowerShell script.
- **Local server:** a zero-dependency Node server, with 21 automated tests (`npm test`).
- **Free public services:** OpenStreetMap Nominatim and OSRM for the real road route, Open-Meteo for live weather.

## Controls

| | Laptop | Phone |
|---|---|---|
| Drive | WASD or arrow keys | Left joystick or swipe |
| Interact with a task | E | On-screen E button |
| Horn, camera, pause | Space, V, P | On-screen buttons |
| Warden | Panel buttons | Tap the panel tabs and buttons |

On a phone the drill fills the screen. Turn the phone sideways for the biggest view.

## Run locally

```bash
npm test     # 21 tests
npm start    # http://localhost:8080
```

Node 18 or newer, no dependencies. Solo play works straight away, and two tabs on one device play together locally.

## Deploy

**Cloudflare (current live version):** see [`cloudflare/README-DEPLOY.md`](cloudflare/README-DEPLOY.md) — `npx wrangler deploy` from the `cloudflare/` folder, free plan, no card.

**AWS (original hackathon version):**

```powershell
cd DhundhSafe
npm test
powershell -ExecutionPolicy Bypass -File .\deploy.ps1
```

The script prints the live link and writes the API and WebSocket addresses into the deployed site, so a phone and a laptop share one live road. If the first load shows no data, run the script a second time.

## Honest limits

- **Training simulation.** In real fog: slow down, hazards on, park off the road, call **112**.
- **Fog sensors are simulated.** The four sensor readings are a labelled sample feed. Driver reports, rooms and alert signups are real saved data.
- **Alert email not configured** on the free Cloudflare server. Signups are stored, but no email is sent. The original AWS version used SNS + SES.
- **Open demo.** There is no login, so judges can open the link and play. Report verification is open too; a real deployment would put Cognito in front of it.
- **Route practice** needs internet for the free map services. If they are slow or offline, the standard route is used.
- Two physical devices just open the live link and share the room code/link; the WebSocket relay is same-origin on Cloudflare.

## Project layout

```text
public/   index.html · app.js · game.js · conditions.js · realtime.js · styles.css · config.js
src/      core.js (rules) · server.js (local API)
aws/      template.yaml (SAM) · lambda/index.mjs · lambda/websocket.mjs
tests/    core.test.js · server.test.js
docs/     screenshots/
cloudflare/  Worker + Durable Objects live deployment (src/, public/, wrangler.jsonc)
deploy.ps1 · amplify.yml · package.json
```

## Hackathon

Built for the **WeMakeDevs AWS Winter Hackathon**, December 2026.


