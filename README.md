# Relay Basin

A real-time strategy game for up to eight commanders and a shared projector. Five relays ring a 1280 × 760 archipelago. Each commander has a protected base. On the shared map, players can watch mining rigs haul ore, squads approach relays, and turrets open fire. Each phone shows its commander's private balance and upcoming payout.

## Play online from a phone

1. Open [Relay Basin](https://relay-basin.old-frog-64fb.workers.dev/) and tap **Create game**. This browser gets the host controls. Enter your call sign and tap **Join match** to play from the same phone.
2. Tap **Copy invite link** and share it with the other players. They can open it on any internet-connected phone or tablet.
3. To put the full map on a projector, open the invite on the device driving the projector, then choose **Projector view**. The projected lobby also displays a QR code players can scan.
4. Choose **Free-for-all** or **2v2** and tap **Start match** on the host phone. In a solo free-for-all, three computer opponents join you. Cloudflare runs the match, so the host phone can close its tab and come back. Use the same browser to reclaim your seat and host controls.

Online rooms expire after about a week without activity.

If you downloaded the ZIP, extract it and open `public/online.html`. Choose **Play online** to reach the live game.

## Host a game on local Wi-Fi

1. On the Windows host PC, double-click **Play Relay Basin.cmd**. Keep its window open for the match. The launcher uses Node.js 18 or newer and all game assets are bundled.
2. Connect the projector as an extended display. Open **Projector view** in the host lobby, move that tab to the projector, and choose **Fullscreen**. Keep the host lobby on the PC.
3. Connect the phones and tablets to the same Wi-Fi. Scan the code on the projected lobby or enter the address beside it. Each person enters a call sign and taps **Join match**.
4. Choose the mode and click **Start match** on the host PC. Free-for-all supports up to eight commanders. The host can run the game without taking a seat.

The host controls are at `http://127.0.0.1:8741/`. The projector path is `/board`. The launcher prints the current Wi-Fi address. If phones cannot load it, check that the host and phones can reach one another on the same network. A guest Wi-Fi network can isolate its devices. If Windows asks about Node.js network access, the private network is the one used for this game.

On a Mac or Linux computer with Node.js installed, open a terminal in the extracted game folder and run `node server.cjs`. Open the host address above in your browser. To download the source, choose **Code → Download ZIP** on GitHub or use the [direct ZIP download](https://github.com/thestateofmotion/relay-basin/archive/refs/heads/main.zip).

## Your first move

**Command** view opens on **Move**. Tap a relay on the map and choose **Send half** to leave a garrison behind, or **Send all** to commit the whole group. **Move**, **Train**, **Strike**, and **Upgrades** share one panel. Switch between them to keep working on the same route. With a destination selected, **Send half** is also available while you train or shop.

In **Upgrades**, choose **Mining** for rigs, cargo and drive, **Research** for squad and missile improvements, or **Defenses** to arm a relay. **Scores** and **Manual** open in the same space. Tap the same utility again or press Escape to return to your command.

Choose **Windows** to keep several commands open side by side. Tap a panel's pin or double-tap its dock button to pin it. Drag a window by its dotted title and resize it with the striped corner. Double-click or double-tap the corner to fit its contents. Drag the side grip, use your mouse wheel, or swipe inside to scroll. Keyboard users can focus the title or corner and use the arrow keys, with Shift for larger steps. **Manual → Reset window positions** restores the arranged layout. Choose **Command** to switch back. Your browser remembers your view, pins, and window positions.

The numbers along the edge show squads at your selected source, training batches you can afford, missile launches you can afford, and available upgrades. A funded strike changes to **ready** when you select a valid target. **Scores** shows the standings, and the field manual holds the rules.

Use **Control detail** to choose how much the buttons show. **Icons** keeps the dock compact, **Labels** adds the command names, and **Help** explains what each command does. The browser remembers this setting across matches.

Your base starts with 12 squads and 36 credits. The **From** card starts at headquarters. Tap a neutral relay with five defenders on the map, then choose **Send half** to commit six squads. If they reach it unopposed, one survives and the relay begins charging for you.

The **From** and **To** cards remember your route through orders, upgrades and a refresh. You can also tap a map site to set the destination or double-tap one you own to set the source. The route shows squad travel time and the stretch where the destination's hostile turret can engage. **Zoom in** lets you swipe around the battlefield. **Fit map** restores the full view. **Ping on table** marks the selected location for everyone.

**2v2** pits Amber against Teal. The host assigns players before launch, and computer commanders fill the empty seats. Each person controls their own bases, orders and credits. Reinforce a teammate by sending squads to a relay they hold. Your team's relays count toward one shared goal of 100 charge.

## What to spend credits on

| Purchase | Cost | Effect |
| --- | --- | --- |
| Train squads | 14 | Adds four squads at headquarters at starting level. |
| Fire a missile | 24 | Travels in about a third of a squad convoy's time. Removes up to five defenders. The relay keeps its owner, even if its garrison reaches zero. |
| Build a relay wall | 18 | Protects one relay you hold. Its five points absorb incoming missile or squad damage before the garrison takes losses. You can rebuild a spent wall. |
| Build a relay turret | 30 | Defends one relay you hold. On an enemy convoy's final approach, the turret tracks it and fires, removing one squad per hit. |
| Range turret upgrade | 24 | Tracks incoming convoys over the final 70% of their route. Fires every 1.5 seconds. |
| Rapid fire turret upgrade | 24 | Tracks incoming convoys over the final 45% of their route. Fires every 0.75 seconds. |

**Training** research adds two squads to each new batch. **Missile** research adds two damage per hit. Both have three levels. Only squads can capture a relay. Headquarters are always protected.

## Mining at headquarters

Every commander starts with one industrial rig. Watch it drive out to the mine, load ore, and haul it home. The first delivery pays **12 credits at 30 seconds**. Headquarters also supplies **0.30 credits per second** between deliveries. Open **Upgrades → Mining** to see when the next load is due and how much it will pay.

| Mining upgrade | First purchase | Second purchase |
| --- | --- | --- |
| Extra rig | 48 credits for a second rig | 80 credits for a third rig |
| Cargo | 24 credits for 16 per load | 44 credits for 20 per load |
| Drive | 18 credits for a 25-second trip | 36 credits for a 21-second trip |

An extra rig starts its own trip immediately. Cargo and drive upgrades apply to every rig when it next leaves headquarters. A load already on the road keeps its payout and arrival time.

Average credits per minute equal **18 from HQ + 60 × rigs × credits per load ÷ trip seconds**. The starter economy averages 42 credits per minute. A second stock rig brings that to 66 and earns back its 48-credit price on its fourth return, two minutes after purchase. With two rigs, the first cargo upgrade adds eight credits per pair of upgraded deliveries and earns back its 24-credit price in three pairs. Mining finances orders and defenses. Holding relays still wins the match.

## Orders and relay defenses

The **Upgrades** button lights up when you can afford mining equipment, combat research, or a defense on a relay you hold. In **Train** and **Strike**, the **×2** and **×3** shortcuts show the quantity and total price for a single purchase. Training batches arrive together at headquarters. Select a neutral or rival relay to arm the missile launcher. Each missile in a salvo costs 24 credits.

To watch a turret in action, open **Upgrades → Defenses**, select one of your relays under **Relay turret**, and build it. Incoming enemy squads give the turret a target. Watch the barrel turn, then follow the shot to the approaching convoy on the projected map. A turret and a wall can defend the same relay. Losing the relay destroys the turret.

Select a built turret in the same panel to choose **Range** or **Rapid fire**. Each turret gets one choice. Look for the long barrel and scanner on a Range turret, or the two short barrels on a Rapid fire turret. You can make a different choice at your next relay.

Each held relay earns one charge every six seconds. Reach 100 charge first or lead when nine minutes run out. Tied scores at the finish share the result. After the match the host can return everyone to the lobby and start another round.

Once per match, one randomly chosen relay surges. At 45 seconds the phones and projector name the relay and start a 15-second countdown. From 1:00 to 1:30 that relay produces double charge for whoever holds it. Capturing it during the surge transfers the bonus immediately. A full 30-second hold earns ten charge from that relay, five more than usual.

A local Wi-Fi game stays in memory until the host process closes. Online rooms save the roster and match in a Cloudflare Durable Object.

## After the match

Your phone opens on your own operations. See how many squads you trained and sent, how many missiles you launched, how much ore your rigs delivered in credits, and how many relays you captured. Taking back a lost relay counts as another capture. **Relays held at finish** shows how many you kept.

The projector replays the charge race before revealing the winner. The map lights the relay that changed hands and briefly holds on key moments. When a side takes the lead within 15 seconds of a capture it still holds, the replay can highlight that same relay as the standings swap. It prioritizes captures of the active surge relay. Free-for-all follows individual commanders, and 2v2 follows each team's pooled charge. Earlier recordings with only score history replay the graph and standings.

Tap **Sound off** on the projector to enable the capture, surge, lead-change and finish cues. The four ElevenLabs clips ship with the game and play locally. Tap **Sound on** to mute. You can skip to the result or watch the replay again. Phones show their stats immediately, and projectors set to reduced motion open on the result.

After the reveal, the projector shows totals for the whole field. Choose any commander to inspect their contribution, open **Score history** for the numbers, or open **Final battlefield** to see who held each relay. Rounds started before reporting was added show their final standings and territory.

## Run your own online copy

From the game folder, use Node.js 22.12 or newer and a Cloudflare account with Workers and Durable Objects. The Worker serves the phone and projector pages. Each room runs its own copy of the same game engine as the local server.

```sh
npx wrangler@4.161.0 dev
```

Open the local address printed by Wrangler. To publish to your own account, run `npx wrangler@4.161.0 login` and then `npx wrangler@4.161.0 deploy`. Wrangler prints your public game address.

Run the engine and lobby tests with `node --test`. While Wrangler is running locally, `node scripts/check-room.mjs` checks eight-player free-for-all, room isolation, 2v2 and bulk orders against the default address. You can also pass a game URL as its argument.
