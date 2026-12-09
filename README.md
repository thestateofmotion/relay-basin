# Relay Basin

A local real-time strategy game for a table of 2–8 people. Five relays ring the interior of a 1280 × 760 archipelago. Each commander has a protected base. The shared map shows incoming squads, turret fire, relay ownership, charge and player pings. Each phone keeps its commander's spending and upgrades private.

## Set up the table

1. On the Windows host PC, double-click **Play Relay Basin.cmd**. Keep its window open for the match. The launcher uses Node.js 18 or newer and all game assets are bundled.
2. Connect the projector as an extended display. Open **Projector view** in the host lobby, move that tab to the projector, and choose **Fullscreen**. Keep the host lobby on the PC.
3. Connect the phones and tablets to the same Wi-Fi. Scan the code on the projected lobby or enter the address beside it. Each person enters a call sign and taps **Join match**.
4. Click **Start match** on the host PC. One human gets three practice bots. Two through eight humans play against each other. The host can run the game without taking a seat.

The host controls are at `http://127.0.0.1:8741/`. The projector path is `/board`. The launcher prints the current Wi-Fi address. If phones cannot load it, check that the host and phones can reach one another on the same network. A guest Wi-Fi network can isolate its devices. If Windows asks about Node.js network access, the private network is the one used for this game.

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

A phone can refresh or return to the same address in the same browser to reclaim its seat. The host keeps the current game in memory until its process closes.
