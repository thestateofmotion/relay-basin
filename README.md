# Relay Basin

A real-time strategy game for up to eight commanders and a shared projector. Five relays ring a 1280 × 760 archipelago. Each commander has a protected base. The shared map shows incoming squads, turret fire, relay ownership, charge and player pings. Each phone keeps its commander's spending and upgrades private.

## Play online from a phone

1. Open [Relay Basin](https://relay-basin.old-frog-64fb.workers.dev/) and tap **Create game**. This browser gets the host controls. Enter your call sign and tap **Join match** to play from the same phone.
2. Tap **Copy invite link** and share it with the other players. They can open it on any internet-connected phone or tablet.
3. To put the full map on a projector, open the invite on the device driving the projector, then choose **Projector view**. The projected lobby also displays a QR code players can scan.
4. When everyone has joined, tap **Start match** on the host phone. Starting solo adds three computer opponents. Cloudflare runs the match, so the host phone can close its tab and come back. Use the same browser to reclaim your seat and host controls.

Online rooms expire after about a week without activity.

If you downloaded the ZIP, extract it and open `public/online.html`. Choose **Play online** to reach the live game.

## Host a game on local Wi-Fi

1. On the Windows host PC, double-click **Play Relay Basin.cmd**. Keep its window open for the match. The launcher uses Node.js 18 or newer and all game assets are bundled.
2. Connect the projector as an extended display. Open **Projector view** in the host lobby, move that tab to the projector, and choose **Fullscreen**. Keep the host lobby on the PC.
3. Connect the phones and tablets to the same Wi-Fi. Scan the code on the projected lobby or enter the address beside it. Each person enters a call sign and taps **Join match**.
4. Click **Start match** on the host PC. One human gets three practice bots. Two through eight humans play against each other. The host can run the game without taking a seat.

The host controls are at `http://127.0.0.1:8741/`. The projector path is `/board`. The launcher prints the current Wi-Fi address. If phones cannot load it, check that the host and phones can reach one another on the same network. A guest Wi-Fi network can isolate its devices. If Windows asks about Node.js network access, the private network is the one used for this game.

On a Mac or Linux computer with Node.js installed, open a terminal in the extracted game folder and run `node server.cjs`. Open the host address above in your browser. To download the source, choose **Code → Download ZIP** on GitHub or use the [direct ZIP download](https://github.com/thestateofmotion/relay-basin/archive/refs/heads/main.zip).

## Your first move

Your base starts with 12 squads and 36 credits. The **From** card starts at headquarters. Tap a neutral relay with five defenders on the map, then choose **Send half** to commit six squads. If they reach it unopposed, one survives and the relay begins charging for you.

The two illustrated route cards remember your selections through orders, upgrades and a refresh in the same browser. Tap **From** to change the departure point. Tap **To** or a relay on the map to change the destination. On a phone, **Zoom in** lets you swipe around the battlefield. **Fit map** restores the full view. Reinforcements can use the same route as the first wave. **Ping on table** marks the selected location for everyone.

## What to spend credits on

| Purchase | Cost | Effect |
| --- | --- | --- |
| Train squads | 14 | Adds four squads at headquarters at starting level. |
| Fire a missile | 24 | Travels in about a third of a squad convoy's time. Removes up to five defenders. The relay keeps its owner, even if its garrison reaches zero. |
| Build a relay wall | 18 | Protects one relay you hold. Its five points absorb incoming missile or squad damage before the garrison takes losses. You can rebuild a spent wall. |
| Build a relay turret | 30 | Defends one relay you hold. On an enemy convoy's final approach, the turret tracks it and fires, removing one squad per hit. |
| Range turret upgrade | 24 | Tracks incoming convoys over the final 70% of their route. Fires every 1.5 seconds. |
| Rapid fire turret upgrade | 24 | Tracks incoming convoys over the final 45% of their route. Fires every 0.75 seconds. |

**Economy** research increases your income. **Training** research adds two squads to each new batch. **Missile** research adds two damage per hit. Each branch has three levels. Only squads can capture a relay. Headquarters are always protected.

To watch a turret in action, open **Upgrades**, select one of your relays under **Relay turret**, and build it. Incoming enemy squads give the turret a target. Watch the barrel turn, then follow the shot to the approaching convoy on the projected map. A turret and a wall can defend the same relay. Losing the relay destroys the turret.

Select a built turret in the same panel to choose **Range** or **Rapid fire**. Each turret gets one choice. Look for the long barrel and scanner on a Range turret, or the two short barrels on a Rapid fire turret. You can make a different choice at your next relay.

Each held relay earns one charge every six seconds. Reach 100 charge first or lead when nine minutes run out. Tied scores at the finish share the result. After the match the host can return everyone to the lobby and start another round.

A local Wi-Fi game stays in memory until the host process closes. Online rooms save the roster and match in a Cloudflare Durable Object.

## Run your own online copy

From the game folder, use Node.js 22.12 or newer and a Cloudflare account with Workers and Durable Objects. The Worker serves the phone and projector pages. Each room runs its own copy of the same game engine as the local server.

```sh
npx wrangler@4.161.0 dev
```

Open the local address printed by Wrangler. To publish to your own account, run `npx wrangler@4.161.0 login` and then `npx wrangler@4.161.0 deploy`. Wrangler prints your public game address.

Run the engine tests with `node --test test/engine.test.cjs`. While Wrangler is running locally, `node scripts/check-room.mjs` checks an eight-player match and an isolated second room against the default address. You can also pass a game URL as its argument.
