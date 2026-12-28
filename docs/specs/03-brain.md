# 03 The brain as built

Status: built on 2026-11-10 and measured (docs/measures/2026-11-10-first-brain.md and
docs/measures/2026-11-10-plans-and-feel.md). This spec says what each module does, what came from
csbih-player's bot and what is new. The numbers are in the code, each with its source in a comment.

## 1. One tick of one bot (`brain.js command`)

1. Look, 20 times a second (`senses.js look`). Each tick the target of a fight follows the enemy while the last
   look saw it (`track`).
2. Buy, once a round, a moment after the round's start (`buy.js`, section 6.2).
3. Decide the goal (`tactics.js decide`): the bomb first, then a known enemy, then the team's plan.
4. Give up a goal that the bot did not come nearer to in 5 s, or at the third jam at one place (`walk.js giveUp`).
5. Fight an enemy seen in the last 2.5 s (`fight.js`), else look where the goal or a sound asks (`aim.js`, `watch.js`).
6. The reflexes of the body, unless the fight holds the feet: off the line of a hit by a shooter that the bot does
   not see (`moves.js flinch`), and out of the line of a fight after its last shot (`sideStep`). The bomb, a
   ladder and a recorded route come before them.
7. Walk to the goal's point unless the fight or a reflex holds the feet (`walk.js`, `moves.js`). The walk holds
   the knife or the pistol on a run (`walk.js runHand`). A bot that holds a place and stands jumps now and then
   (`moves.js idleJump`).
8. The small rules of the hand: the knife only while the walk holds it, a reload in a quiet moment, the plant and
   the defuse.

## 2. Senses (`senses.js`)

Ported from `bot.js look` and `hear`, with these rules made strict:

- A bot sees an enemy in its view field (53 degrees each side, the picture of a 16:9 screen in the Player) with a
  clear line to the head or the chest, and no smoke between. A sound near it draws the eye
  to its maker at once inside that field. Out of it the sound turns the view after the bot's reaction, and gives no
  target (2026-12-12; before: 70 degrees, and a shot from behind up to 1400 units was seen in the same look).
- The picture is 37 degrees high each side of its middle. A part of the body in it is enough (2026-12-22; before: no
  limit, and a bot saw an enemy right over its head).
- With zoom, the angle from the centre must also fit in half the field of the current zoom level. This check
  uses both yaw and pitch for an enemy and for a bomb on the floor. Smoke hides that bomb too.
- A dropped bomb that a CT saw lies at that place for the CTs until one of them looks at the place and the bomb is gone, sees it
  at another place, or hears the call of the plant (2026-12-24; before, the CTs knew of each pick-up at once). The game tells the
  drop and the pick-up to the Ts only.
- No distance hides an enemy (2026-12-22; before: a limit for each gun, 1190 to 1630 units for pistols and rifles, past
  which the bot did not see the enemy at all). With a shotgun or a knife it opens no fight past 700 or 1190 units
  (`weapons.js ENGAGE`), but it calls the enemy to its team. An enemy far away stops each run, also one with little time
  (the owner's ruling of 2026-12-22: a rule that let such a run pass a far enemy moved no gate and went back).
- The target is the nearest enemy that the bot noticed. The enemy of the running fight counts with 75% of its distance
  (2026-12-22; before, two enemies that came nearer in turns started the reaction again and again, and no shot fell).
- Between looks the target moves at its last visible velocity. The kill feed can end the fight.
- Seen is not noticed: an enemy at the edge of the view or far away takes longer, as in csbih-player.
- **New:** an enemy that the bot cannot see or hear changes no command. The reference bot draws its gun for an
  enemy within 2000 units inside the view cone, through walls. Test: gate G6 in `test/brain.test.js`.
- A hit whose shot the bot did not hear turns its eyes to the side of the hit, as the HUD shows it: the bearing
  with an error of 15 degrees, at a guessed 600 units. A grenade's hit tells no side.
- A shot or reload gives a sound once, in the frame of the event. The bots in range estimate its place then.
  A hit gives its direction once. Later silent movement cannot change either estimate.
- A sound gives the place of its maker at most each 0.3 s (the step of a run), each time with a new error of 8% of
  the distance. Between two the bot keeps the last place: it does not track a runner through a wall.
- **New (2026-12-22):** two things follow a sound (`senses.js hear`). The alarm: one reaction after the first sound within
  1200 units the gun comes out, whoever makes the next sounds. The attention: the view and the tasks go to the nearest
  maker. The ear knows no names: a sound from where the last maker can be by now is the same runner. A sound from the same
  side (30 degrees) goes on with the same reaction. A maker on another side takes the attention only when it is nearer than
  75% of the distance of the first, or when the bot let the first sound pass. Before, two enemies that ran side by side
  started the reaction again on nearly each tick.
- **New (2026-12-02):** the height of a heard place has an error of 15% of the distance, and the place takes the
  height of the floor of the graph nearest to it: a sound from the floor above can seem to come from the bot's own
  floor. After the last sound the place lies 30 units further off for each second (`senses.js ageNoise`). The view
  goes to where the maker of the sound comes into sight (`watch.js noiseAim`). Follow the path from the
  estimated place to the listener. A drop from the listener can have no return path. Check the last 60 nodes
  in the direction of approach. With no such place the bot keeps
  its view: it never looks at the hidden place itself. A hit is the exception, because it tells a side and no place:
  with no such place for its guess, the view turns to the side of the hit.
- **New:** a CT learns where the planted bomb lies by a look at it, by the beep within 1000 units, or by standing in
  a site that has none. The reference bot reads the bomb's place from the world.
- When the last T dies with a plant, CTs run with the knife if the travel and defuse time fit.
  Keep an active defuse. If time is too short to start, leave the blast area. Search only while there is time.
  Use takes priority in reach. The other CTs have free time once a teammate starts the defuse.
  After the defuse with no enemy left, take a visible upgrade within 450 units on a clear walk if
  there is time before restart. Prefer a primary, then rifles and sniper rifles. Use price within a group.
  Reserve each item for one CT. End a chain of jumps and check the floor under a jump for the item height.
  Change an occupied slot only on the ground within touch range.
- A CT at the bomb tries each defuse that the game can still accept: with 5 s left with a kit, 10 s without (the owner's
  ruling of 2026-12-22). On the way it needs 0.25 s more, and the way (`tactics.js defuseNeeds`).
- A T knows its team's bomb, as the radar shows it. Every player counts the bomb's seconds from the call.
  A T within 2,000 units hears a defuse start. After its reaction time it checks the bomb. The check ends when
  the bot sees the place empty, all CTs die, 10 s pass, or the plant ends. A silent stop gives no information.
- **New (2026-12-02):** an enemy that a player sees goes to its team as a call (`senses.js callOut`, `team.js`): a
  rough place, as a voice or the radar gives it. The place is a floor of the graph, with a mean miss of 75 units
  for an enemy beside the caller and 150 units for a far one. A player that still sees the enemy says the place
  again at most once a second. The place that the team holds lies 30 units further off for each second of the
  call's age (`team.js where`). The exact place of an enemy stays with the bot that sees it.
- The deaths and the places found empty go to the team at once.
- The kill feed names the killer. The victim's team keeps the place of death from the radar. For a trade it
  uses a call of the killer less than 1 s old, with the error and age of that call. A death does not refresh
  the call. Without a recent call, or for a grenade kill, the record has no place for a trade. After a kill with a
  gun the bots then watch the place of death.

- **New (2026-12-23): a plant that no event told** (`plantTold`). A retake server puts the bomb down itself, after the step
  of the world, so no event came: the CTs held their normal posts for 7 to 20 s, and the Ts did not know the site of their
  bomb. The brain now reads the state of the bomb in the frame, as the game tells a plant to every player. On a retake
  server the CTs know the site too, for the server announces it. A bomb more than 100 units from the known one, or one that
  goes off later, is a new plant: the CTs forget the place of the old one.

## 3. The hand (`aim.js`, `fight.js`)

Ported from `bot.js aimAt`, `hand` and `fight`, where the numbers were fitted to the players of the demos:

- A flick of bell-shaped speed that lands a little short or long, a pause, a correcting move, then pursuit with a
  tremor. The time of a move follows Fitts' law.
- The reaction time before the first shot; the first shot before the view settles; bursts by range; the recoil
  pulled down by the profile's control; the knife. The scope of a sniper rifle has its own rule since 2026-12-03
  (below).
- **New:** the shots of a burst are counted from the clip, so the brain needs no weapon state of the host.
- **New (2026-12-02):** the enemy of a fight that was out of sight for more than 0.15 s and comes back within a
  second starts no new fight. It takes a short new reaction: 0.3 to 0.5 of the profile's `reaction`
  (`fight.js seeAgain`). Before, the trigger went in the look that saw the enemy again.
- **New:** past 400 units, no shot while the gun spreads wide from the run (`moves.js fightStep`): a stand is
  reached with the keys against the run (the counter-strafe), and a strafing bot walks while it fires a rifle.
  Nearer, the gun fires at once and the stop comes while the shots go.
- **New:** one strafing fight in three is fought on the run (`fight.js RUN_GUN`). The players of the demos fire 7
  to 13% of their rifle shots on the run, the reference bot 22%.
- **New (2026-12-02):** the fight knows how long its gun cannot fire (`gunWait`): the bolt of an AWP or a Scout,
  the pump of an M3, the draw of the gun from the change of the hand, and a reload that runs. The times are in
  `weapons.js` (`drawOf`, `reloadOf`, `cycleOf`). The feet and the dodge read it; the trigger does not.
- **New (2026-12-02):** a pistol further than 700 units fires rows of 2 to 4 taps with a rest of 0.3 to 0.5 s, as a
  rifle fires bursts. Nearer, it fires on.
- A pause of the fight (`fight.js refills`): the bot fills its clip again as often as the recorded players do, by the
  part of the clip that is left. For a rifle: 68% of the pauses under 20%, 50% at half, 15% over 80%. A pistol is
  filled more often, a sniper rifle almost never. The reload starts 0.5 s (the middle) after the last shot or sight.
  An enemy that runs near changes nothing: the players reload then as often as in quiet.
- **New (2026-12-02):** a bot with an empty clip and no pistol to take, or with a reload under way, leaves the
  trigger alone and gives its feet to the reload (section 4), in the sight of the enemy and out of it.
- **New (2026-12-02):** a sniper that meets an enemy within 600 units with the pistol in the hand (in the 2 s
  after a fight with it) fights with the pistol (`s.keepPistol`). Further away it takes the rifle.
- **New (2026-12-03): the scope of a sniper rifle** (the owner's ruling; `fight.js scopeReady`,
  `weapons.js NO_SCOPE`). A shot without the scope goes only at an enemy within 300 units, from player to player.
  Further away the shot goes through the scope, and it is aimed:
  - The scope goes up with the first move of the hand, at an enemy in sight.
  - The eye needs the scope up for 0.8 to 1.25 times the profile's `reaction` (0.22 to 0.35 s for the default
    profile): the picture changes, and the eye finds the enemy again.
  - The crosshair lies on the body (inside its half width and 0.5 degrees, with no wider room for a first shot)
    for 0.08 to 0.16 s times the profile's `handTime`, without a break.
  - The feet stand for the shot, at each distance.
  - Each shot starts the eye and the hand again. After a shot of an AWP or a Scout the game brings the scope back
    with the bolt; the bot presses for it only when it is still off 0.05 s after the bolt.
  - An automatic sniper rifle (G3SG1, SG550) fires one shot through the scope, then rests 1 s and 0.7 s (times 1
    to 1.25): the time in which the game gives its accuracy back. Near, without the scope, the trigger stays
    down as before.
  - With the bolt at work, an enemy within 600 units that a look after the shot still sees, and a pistol with a
    round: the pistol comes out when its draw ends 0.2 s or more before the bolt does, and it stays for that
    fight.

  Before, the limit was 400 units to the point of the aim, the trigger went in the tick after the scope came up
  (56 of 100 shots through the scope left within 0.05 s of it; the recorded players: 3 of 100 within 0.2 s), and
  near, a scope that was up went off through its second level. The game core has no delay of the accuracy after
  the scope goes up: the spread reads only whether the scope is up (csbih-player `weapons.js`, `combat.js`).
  The measures are in docs/measures/2026-12-03-rulings.md.
- **New (2026-12-23): the drift of the crosshair** (`aim.js hand`, the ruling of the owner: the aim goes for the stomach or the head
  and is never locked). In a fight a slow wander to the side lies on the wanted point: a spread of 0.5 degrees at 750 units,
  more on a near enemy (the power 0.6), half of that through a scope. The number `drift` of the profile scales it: 0.5, the
  choice of the owner (1 is nearer to the players and loses 5 rounds of 100 more against recorded teams). The hand follows it and does not feel it. The eye sees
  it: with the crosshair off the body the trigger waits. Within 0.25 s of a shot the drift falls to 0.4 of itself: the
  recorded players' error at 600 to 1,000 units is 1.1 degrees 0.5 s before a kill and 0.52 at the kill, the bots' 0.73 and 0.48
  (0.67 and 0.46 with no drift, 0.83 and 0.60 with `drift: 1`). The lag behind a running enemy was right before: 0.06 s for both.
- **Measured against the players of 520 demos** (`tools/players.js`, docs/measures/2026-11-10-players-aim.md):
  the share of the kills with a shot to the head (41 to 44%, the players 42.1%), the crosshair error at the first
  sight and at the first shot, the time to the first shot and the turn before it lie inside the spread of the
  players. For the same size of turn the hand is not faster than the players', and the first shot comes later.
  Outside the spread: the share of the head with a pistol (too low) and with a sniper rifle (too high). In a long
  burst the players pull the crosshair further down than the hand does. The bot makes more large turns than the
  players: its crosshair lies further from the enemy at the first sight.

## 4. The feet (`walk.js`, `moves.js`)

Ported from `bot.js walkTo`, `climb`, `stuckCheck` and `giveUp`: the way pulled tight, the ladders, the side step
round a teammate, the jump of a stuck bot, the island of the graph.

- **New (2026-12-23): the ducked links** (`nav.js duckLinks`). The brain adds to its copy of the graph the straight walks of
  up to 160 units that only a ducked box fits, where the way round is longer than 600 units: the window of site B on
  de_dust2 and the room under a wagon of de_train. The host's arrays stay as they are. The search prices such a link at
  300 units more; the feet duck from 40 units before it to the far side (`walk.js`). A sill higher than a step holds the
  ducked box up, as on the way out of B on de_dust2: the bot jumps over it, ducked, at a height at which the gap is free
  (`nav.js duckHeights`).
- **New (2026-12-23): the walks that no player can go.** The graphs hold some walks up a slope that is too steep to stand
  on (a normal under 0.7). In the movement of the game 2 of 147 such walks went up. The brain closes them (`nav.js
  steepFloors`, `STEEP`). A bot slid back there again and again, at the crates before the window of B too.
- **New:** a jump is dear. The game slows the run for 1.3 s after it. The search prices a jump edge at 180 units,
  and on a walk edge the bot jumps at a ledge only once the ledge holds it up. The reference bot jumps on stairs.
- **New (2026-12-22):** the view on a run with no enemy known (`watch.js runView`). For 75% of the spells of 1 to 2.5 s
  the bot looks at the furthest floor in its sight on the way of the enemy from its spawn, when that floor lies 12 to
  100 degrees off the run and the enemy can be there within 5 s. Recorded players look there with a middle error of 13
  degrees (44 degrees to the line of the run). Before that time, and in the other spells, the view goes along the run.
- **New (2026-12-22):** the side step into a known angle (`moves.js openAngle`). On the way to a sound, a hunt or a
  trade, when 40 or 72 units to a side open the line to the place of the enemy, the bot takes that step first.
- **New:** the bunny hop (`hop`): by the profile's habit (`jumpRate`, `hopChain`), on a straight open run, never in
  a hurry. In the air the forward key is up, a strafe key is down and the view swings 8 degrees across the way. The
  next jump comes on the landing, now and then a tick or two late. `hopChain` is the part of a player's flat jumps
  that follow another in a chain (the middle player: 0.17). A bot with that number has 16% to 19% of its flat
  jumps in a chain (docs/measures/2026-11-13-feet.md).
- **New:** the tap of the duck (`duckTap`), the duck on the mouse wheel: the duck key down for one tick on a calm
  run or wait, at the profile's `duckTaps` a minute, in rolls of one tap or a few. The game lifts the player 18
  units and they fall back; the run keeps its speed. Never near a sign of an enemy, in a hop or on a walk.
- **New:** `jumpRate` is the real jumps a minute of the live play, and `strafeBeat` sets how long a step of a fight
  lasts.
- **New (2026-12-02): the feet of a fight** (`moves.js fightStep`, `sideStep`). While the gun waits, a bot steps
  to a side: in the rest between two bursts, in the bolt, the pump, the draw and the reload, and in a turn of
  the view of more than 25 degrees. It ends the step early enough to stand for the next shot (`stopSeconds`: the
  counter-strafe, then the friction), so each shot leaves from a stand as before. With an enemy within 400 units
  the step lasts the whole wait, and the stop comes while the first shots go: the gun fires at once there in any
  case. This holds for each gun. The
  side holds over the steps and changes after `strafeBeat` seconds of steps (0.7 to 1.3 times), or at once where
  a wall, a ledge (no floor within 36 units under the end of the step) or the loss of the enemy ends it.
  `moveInFight` keeps its meaning: the part of the fights whose shots leave on the move, at a walk for a rifle. No
  gun counts as steady in the air: past 400 units a bot does not fire there.
- **New (2026-12-02): the step out.** After its last shot at an enemy that fell or left its sight, a bot steps on
  to a side for 0.4 to 0.9 s (`brain.js`, `fight.js STEP_OUT`). In one fight of ten, a bot that was hit in the
  last 3 s or hears shots jumps on that step (`moves.js jumpOut`).
- **New (2026-12-02): the dodge** (`moves.js dodge`). A hit, or the shots of the enemy in sight (these count
  half, each 0.6 s), draw a short duck of 0.35 to 0.8 s with a chance of three times `duckInFight` (0.6 at most),
  or a jump away with a chance of 0.5. The jump comes only while the gun cannot fire for 0.7 s (a jump is 0.67 s in the air), from a
  step of 100 units a second or more, with room over the head and no stamina of a jump before.
- **New (2026-12-02): the feet of a reload** (`moves.js reloadStep`). The bot goes to the nearest place that one
  straight walk reaches and that the enemy's place does not see: 64, 128 or 192 units to a side, back to a side
  or straight back, with a floor under it. There it stands. With no such place it goes to a side and back for the
  whole reload. The place is looked for once for a reload (up to 60 traces).
- **New (2026-12-02): the hit of a shooter that the bot does not see** (`moves.js flinch`). For 0.5 to 0.9 s the
  bot goes behind the nearest cover from the side that the hit gave, else across the line of the shot, in three hits
  of ten with a jump. `tactics.js` does not take that hit for an enemy about to come: a bot that waits does not
  plant its feet for it.
- **New (2026-12-02): the knife on a run** (`walk.js runHand`). `knifeRun` is the part of the run time with the
  knife out, as csbih-player measures it. A bot counts its run time and its knife time over the rounds of a match
  (`bot.hand`, with 15 s of run to start), and takes the knife for a run once the profile owes it 2 s, the run
  ahead counted in. The gun is back before the bot can meet an enemy: at its draw time and 0.3 s of a run, and
  150 units, before the point of the run (412 units for a rifle); for 8 s after a sign of an enemy near (a sight,
  a hit, a sound within 1,200 units, a call of the team about a place that near: `brain.js s.threatAt`); and out
  of the bot's own part of the map: where the run from the enemy's spawn is not longer than the run from its own
  by 600 units and two draws of the gun at a run (975 units for a rifle; `sites.js runsOf`). Both teams leave
  their spawns at the same time, so nearer to the middle an enemy can come into sight before the gun is out. A shot further away does not take the knife back. A clip under half is filled first.
- **A sniper rifle** (AWP, Scout, G3SG1, SG550) has no rule of its own for the hand on a run (the owner's ruling of
  2026-12-03: "players level"). The knife rule above holds for it as for every gun, by the profile's `knifeRun`,
  and its long draw brings it back sooner: 587 units before the point for an AWP, with its draw of 1.45 s. From
  2026-12-02 to 2026-12-03 a bot with a sniper rifle took the knife on each calm run and the pistol where an
  enemy may be near (`0922a72`); that put the rifle in the hand in a quarter of the runs, under the players
  (docs/measures/2026-12-03-rulings.md). **New (2026-12-23):** after a shot of an AWP or a Scout, a
  hit, a kill or a miss, the bot steps behind the nearest cover and comes back 0.35 s before the bolt ends (`moves.js
  boltStep`). The bot counts its shots in each tick, for a kill ends the fight (`fight.js countShots`).
  With no cover near, a sniper steps to a side for the bolt and stands again for
  the next shot. On the route of a recorded player a bot holds what that player held.
- **The scope at rest (2026-12-22).** A bot that stands at its place with a sniper rifle and a free line of 600 units or
  more looks through the first level of the scope and holds the view on that line (`brain.js holdsAngle`). It takes the
  scope off when it moves or hears an enemy. The recorded players have the scope up in 84% to 91% of a stand and in 14% of
  a run (docs/measures/2026-12-22-awp.md).
- **New:** the bot counts its own jumps of the round, and the hop comes more often while the count is under the
  profile's `jumpRate` and less often over it.
- **New:** where a bot comes no nearer to its point for 0.5 s, within 64 units of it, it stands. The point can lie
  between two floors, or a teammate can stand on it.
- Near a bend with a hidden path or a blocked forward view, a follower within 160 units of a moving
  teammate takes a separate line. Check the box, the floor and other players' steps. With no space,
  leave a 96 unit gap while the leader moves. A stopped player uses the usual recovery below.
  This applies across roles, including a hunt and a run to a dropped bomb. Exclude fights, jumps,
  ladders, the defuse run and escape.
- **New:** a bot that a standing teammate holds up for 0.4 s asks for the way (`team.way`, a call on the radio).
  The teammate steps 72 units aside where it has room and a floor under the step, else on ahead, and stays out of
  the way for 2.5 s (`makeWay`). Only a bot that waits makes way: a T at its place of the formation, a CT at its
  post with no enemy in sight. At a post of a fight (after the plant, an ambush, a cover) a bot keeps its cover:
  the step out of it cost the Ts rounds. Near its own point the held-up bot waits 4 s instead of pushing. It
  waits once: held up again within 10 s, on the way to the same point or within 96 units of the place of that
  wait, it is jammed (below).
- **New (2026-12-02):** the player in the way of a stuck bot is a teammate that stands ahead on its walk, within
  48 units. A teammate at its back is none. Any other body shows by the level alone, as a person feels it: the
  bot has stood for 0.25 s (under 30 units a second, and not on a ladder) and its box is free 24 units ahead in
  the level. No trace sees a player (spec 02), and only the senses read an enemy. A bot that is only slow (ducked,
  at a turn, at the start of a walk) is at no body. The bot steps across its walk and on along it: to the side with
  more room in the level, else away from the teammate, else to the right, so that two bots that meet head on
  pass each other. It does not jump at a body.
- **New (2026-12-02):** the jam. A bot that wants to move and stays within 24 units for 1.2 s is jammed: a
  body or a door holds it, and the step aside and the jump did not free it. The jam has its own clock, because a
  new way starts the stuck clock again each second. Its circle has a height, and a ladder stops the clock: at the
  top of a ladder the game counts the feet and the ladder both, and a bot that goes down stays in one place of
  the level. The bot steps back for 0.5 to 1 s, up to 96 units: straight
  back, else back to a side, else to a side, where the level leaves the most room, with a floor under the end
  of the step and no teammate in it. Then it comes again. The second jam within 96 units of the first shuts the
  step of its way for 15 s, so the next way goes round it. The third lets the goal go when its point lies further
  than 64 units, as the give-up of 5 s does; nearer, the bot stands for 4 s and tries again, and keeps what it
  knows of the round. A step that a body or a door held up is not marked as failed for the round.
- **New (2026-12-02):** a door. The graph was built with every way free, so a walk step on the flat that the
  level stops now is a door in its swing or its slide. A bot does not jump at it, and the jam takes the bot
  back out of the door's way. On de_nuke a door that opens toward a bot waits for the bot to leave its swing.
- **New (2026-12-02):** the stand at the end of a way (the rule above: no nearer for 0.5 s, within 64 units) has
  an end. After 3 s the bot walks at its point again for a moment, where the level leaves the straight walk to
  the point free. A bot that stands comes no nearer, so the stand lasted for the round: a bomb carrier one floor
  short of its place stood outside the site and did not plant.
- **New (2026-12-02):** a stuck bot with no floor near it, or with a nearest floor that no straight walk of its
  box reaches, stands off the graph (a gap beside a wagon of de_train). Its way starts at the nearest floor with
  a way to its point that a straight walk reaches. A ducked bot is measured with its ducked box.
- **New (2026-12-02):** a pit. A floor that a drop leads into and that no walk, jump or ladder leaves has no way
  back (`nav.js noWayBack`: no way to the core of the level, the largest set of floors that all have ways to
  each other). `nav.js reaches` says no for such a floor, so no post, no place in a site, no cover and no place
  to check lies in one. On de_inferno a pit of 20 floors beside bomb site A was a post of the CTs.
- **New:** at the foot of a ladder on its way down, a bot that hangs there jumps off, also when its point lies
  higher than the foot. The ported rule let it hang there.
- **New:** at the top of a ladder with its floor on the open side of the ladder's face (a ladder beside its
  platform), a bot keeps its face to the ladder, climbs until its feet clear the floor, then steps off sideways.
  A floor straight behind it takes a jump off the ladder. A view turned to such a floor turns the climb into a
  descent, because the game moves a player on a ladder along the view.
- **New:** an island of the graph is a floor that no way leaves. A bot on one walks straight to the nearest joined
  floor that a straight walk reaches, and starts its way from that floor. It counts as able to reach the level
  (`nav.js reaches`), so it gets a goal there. It asks the 32 nearest joined floors first, then every joined
  floor within 640 units, then the island's own floors (nearest first by the island's ways) for one with a
  straight walk out, and goes there by the island's ways. One search against the ways tells the floors with a
  way to the goal (`nav.js waysTo`). The search of an island takes up to 24 ms in one command, once for an island
  (docs/measures/2026-11-12-night.md, section 5).
- **New:** a give-up marks the step of the way that the bot stood before as failed, as a stuck walk does. A climb
  holds no stuck clock, so a ladder that the bot cannot take shows only at the give-up.
- **New:** a bot that waits at its place jumps now and then (`moves.js idleJump`): by chance at the rate of its
  profile, with no sign of an enemy for 5 s, and never over its count. About half of the players' jumps on the
  flat start from a stand. A rule that lets the bot catch up with its count puts the jumps of a team into the
  seconds when the enemies arrive, and loses the first fight.
- Gate G7, the jumps (docs/measures/2026-11-11-night.md, section 5): fatalbot jumps 2.9 to 6.3 times a minute
  with the players' profiles, the players 4.3 to 7.9. It fires fewer rifle shots on the run at a distance.
- The body in a fight and the hand, by the gauge of 2026-12-02 (`arena.js gauge`, the line "G9 body";
  docs/measures/2026-12-02-feet-and-knife.md). Inside the numbers of the recorded players of four maps: the rests
  between two own shots with a step (52%; the players 49% to 68%), the jumps in a minute of fight time (3.1; 2.9
  to 3.5), the seconds of side steps for each change of side. Nearer than before and still outside: the fights
  with side steps (63%; 78% to 83%), the fight time with a side step (31%; 37% to 44%) and the fight time ducked
  (7%; 8% to 19%). The knife is out 19% of the live time (17% to 21%). A bot with a sniper rifle has it in the
  hand in 47.5% of its runs since 2026-12-03 (the players 36.5% to 56.5%; 24% with the sniper rule of
  2026-12-02). G1 did not move by more than its noise (72.7% against 70.8% of 1,536 rounds).
- The scope, by the gauge of 2026-12-03 (the lines "G9 scope"; docs/measures/2026-12-03-rulings.md): in the demo
  arena no shot of a sniper rifle past 300 units leaves without the scope (the players: 10 of 100), all 16 kills
  without the scope are within 300 units, and no shot leaves within 0.2 s of the scope going up (the players: 3
  of 100).
- To come: the peek at a corner, the jiggle at an angle, the jump onto a box with the legs up as a habit, the
  duck into a hatch.

## 5. Tactics (`tactics.js`, `watch.js`)

Ported from `bot.js decide` and `tactics.js`: the plant, the defuse with its count of the seconds, the guard of a
defuser, the posts of the Ts after the plant (a floor 300 to 1,200 units from the bomb, section 6.1b), the escape
from the blast, the hunt, the ambush and the cover.

- **New:** at rest a bot looks at the point where an enemy comes into sight on its way from the enemy's side
  (`watch.js restLook`), then at the long lines of the place. The reference bot takes the angles of the demos,
  which this brain does not read yet.

## 6. The team (`plan.js`, `roles.js`, `sites.js`, `team.js`)

New. The reference bots have no team plan.

- `sites.js` finds the ways into each bomb site and the posts that watch them from cover, from the graph and the
  level's lines of sight, once a map, when the brain is made (25 ms, and up to 270 ms on de_nuke, where the timing
  of the posts asks many floors).
- Without a recorded formation, a player has a preference for going first. It comes from the aggression of
  the profile plus a draw from -0.08 to 0.08. The draw uses the match seed and the player id. It stays the
  same when the player joins again and does not use a draw of the hand. `debug(id)` gives the role and partner.
- The CTs with the lowest preference hold the sites, one anchor at each site. Extra CTs are rotators.
  One rotator per site can take a post 900 to 1400 units from the site, at least 900 from all other sites.
  It must see a way in and get there in time. Its nearest teammate at a post must be 240 to 960 units away.
  Without such a post the rotator takes a normal post.
- Each CT takes a post of its site: first a way in that nobody watches, then a crossfire on one.
- A post says whether a defender is there in time: half a second before the first attacker within 1000 units has
  a line to it, both from their spawns by the graph at 240 units a second. A CT that runs from its spawn takes a
  post in time. A site with fewer than five such posts gets floors further back on the CTs' side, out to 1600
  units, that see the site or a way in. On two sites of the measured maps (A of de_aztec, the upper site of
  de_nuke) the Ts are at the way in before the CTs are at their posts. A longer lead or a longer reach takes the
  forward posts of other sites away and gives the Ts more rounds (docs/measures/2026-11-11-night.md, section 4).
- A CT with a post holds it on a contact, and watches where the enemy comes into sight. The one CT that trades
  the death of a teammate leaves its post for the time of the trade.
- At most two bots of a team hunt one enemy (places within 400 units). The others that hear it watch for it.
- A bot with no primary takes one from the floor when it sees it within 500 units and saw no enemy for 0.7 s, one bot
  for each gun: the nearest (`tactics.js loot`). The bomb, a trade and a clock under 30 s come first.
- After a defuse a bot leaves a gun to the teammate near it that has the weakest one (`tactics.js neediest`).
- The CTs rotate to a site when the team saw 60% of the living Ts near it within 6 s. They go to another site when
  the team sees more of the attack there, and home when it saw no T at the site for 20 s.
- Before that, a part of the team goes: the first T that the team sees at a site
  brings the defenders of the other site over, the nearest first and one a second, and one of them stays.
  A rotator can take the place of an anchor if its way is less than 240 units longer.
  They go back when no T was seen at that site for 20 s, or when the team sees an attack at another site
  (`plan.js lean`). The recorded CTs travel after the first death of a round; the bots held their posts
  (docs/measures/2026-11-12-night.md).
- **New (2026-12-02): the death of a teammate** (`tactics.js deathToAnswer`, `tradersOf`). Each living teammate
  within 1,200 units answers the death after its reaction time. With a recent call of the killer, the
  nearest free teammates within reach go for the trade: two Ts within 1,000 units, one CT within 700. Free is: a
  bot of this brain, not the bomb carrier, not on the route of a recorded player, not under 35 of health, with no
  enemy in its own sight. They are chosen
  once, at the death. A partner gets 240 units off its distance for this choice, after the test for reach.
  A trader runs for the killer's place, and holds its angle once it has a line to that place.
  Every other teammate within reach turns to where the killer comes into sight and watches for 3 to 6 s: a CT
  with a post from its post. With no call of the killer nobody trades, and the teammates watch the way to the place
  of death. A bot under 35 of health takes cover from the killer's place. A death that the
  killer's own death avenged asks for nothing, and a trade or a watch that runs for it ends. Each death has its own
  answer: a second death does not erase the first, and a trade goes on over the watch of another death. Until a bot has taken the death in, the call of the killer starts
  no task for it. A bot that plays the route of a recorded player keeps its route.
- **New (2026-12-02):** the place where a teammate died is dangerous for 10 s (`walk.js dangerOf`, by
  `team.js deathsAt`): each of its floors costs a way 40 units more, so a way round it that is up to 480 units
  longer is taken. A teammate within reach finds its way again at once, and has its gun out. A run that the round
  waits for (the defuse, the escape, the fetch), the run of a trade and a route pay no such price.
- The sound of a defuse sends the two Ts with the shortest way to the bomb. The others hold their posts.
- A defuser looks at the bomb: the recorded defusers have it 6 degrees off the middle of the view, 18 at p90. It
  holds the use key until it has reacted to an enemy in its sight, and goes back to the key 0.3 s after the last sight.
  With under 1 s of the defuse left it does not let go. It does not turn away from a flashbang of its team: the game ends a
  defuse when the view leaves the bomb. The CT that would end the defuse first gets it, by its way and
  its kit (`tactics.js defuserOf`), but not a CT in a fight and not one with too little time. The other CTs within 640 units of
  the bomb guard, a CT with its own way from 320 units on, and a guard keeps its task out to 640 units. A guard takes a floor
  150 to 450 units from the bomb with a line to it, with cover from a fresh call or a way in, 180 units from the other guards.
  Each guard watches another one. A guard stays while the defuse beside it can end in time.
- **With no T alive** (the ruling of the owner of 2026-12-23) nobody guards: all run for the bomb until a defuse starts. While it can
  end in time the others are free, and from a bomb that can go off they run (`tactics.js retake`). A CT gives its own defuse up
  only where the fastest straight run comes too late. One with no kit whose defuse can come too late leaves the bomb to a CT with a kit. The kit of a person is not
  known, so with the time for the short defuse only they run too.
- **New (2026-12-23): two ways to a planted bomb** (`walk.js splitWay`). The CTs form two groups: a CT leaves the short way only
  while more of the CTs before it are on that way than off it. The CT that gets the defuse is before all others, for a kit on the
  long way comes too late; when the team chooses another one, the ways part again. For the second group the last 1,000 units
  beside that way cost more, and a way that is over 900 units longer is not taken. On de_dust2 one CT comes to B through the doors and the
  next one through the window. A CT with its own way ends it before it guards. For a plant that nobody saw, the CTs
  go to the site where the team last knew the attack (`tactics.js attackedSite`), not to the nearest one.
- After a plant the CTs give the retake up by the count of players, as a call of the team: with a chance of 8%
  with the Ts one ahead and 22% with two or more ahead, drawn once for each count of the round. A CT within 500
  units of the bomb plays on, and a teammate at the bomb ends the call. A CT that saves hides
  out of the blast: near, on open floor and with few long lines to its place (`tactics.js savePlace`). On a retake server no
  CT gives up by the count, for no next round needs the gun. There a CT plays on until the fastest straight run and its defuse
  come too late, and then it runs from the blast (2026-12-28). A CT that saves looks at the bomb
  only with a clear line to it, else where an enemy comes into sight. The recorded CTs are alive at the blast in 16% of
  the plants.
- **New (2026-12-28): the run out of the blast** (`tactics.js fleeGoal`). A CT that leaves a bomb fights on while it has time. With
  only its run out of the blast and 1 s left it runs with the knife in the hand, also with an enemy in sight, and does not turn
  back into the fight. Before, a T in sight held it beside the bomb until the blast.
  The place out of the blast is the one with the shortest way by the graph, not by the straight line: on de_nuke the way fell from
  2,650 to 1,520 units. A map with no such place gives the floor furthest from the bomb.
  A CT that is too late itself, within 640 units of the bomb, first covers a teammate that can still end a defuse. It runs when
  nobody can.
- **New (2026-12-29): the defuser waits for its cover** (the ruling of the owner of 2026-12-28, `tactics.js waitsForCover`). With a T
  alive, the CT that gets the defuse takes a guard post near the bomb until a teammate stands at its own post, or a person is within
  640 units of the bomb. It waits only while it has 7 s more than its way and its defuse need. A CT that is alone does not wait.
- A CT that comes into a round after its start (the bot of a replay takes over for a player) takes a post at the
  site nearer to it.
- The Ts take one site together, chosen at the round's start. Each T first waits on a way to that site, short of
  the way in, out of sight of the site and its regular posts (`sites.js stagePlaces`). A site with no such
  place is run at once. The plan draws the second for the first T in the site, with a middle of 34 s and
  limits of 18 and 75 s. Each T allows for its travel time to the site.
- **New (2026-12-23): the rush** (`rush.js`, the ruling of the owner of 2026-12-23). At the start of a round the Ts can call a
  rush: no wait on the ways, no places, all of them run to one site together. The chance comes from the situation:
  - the buy: 50% with pistols in the middle of a half, 27% in the first round of a half, 30% with a force buy, 12% with a full buy;
  - the money of the CTs: 1.4 times as much after the first round that they lost;
  - the score with a full buy: 1.3 times as much with a lead of four or more, 0.7 times as much when four or more behind;
  - three lost rounds in a row with pistols: 1.4 times as much. The limit is 75%.

  The numbers are the shares of the recorded teams (docs/measures/2026-12-23-situations.md). The site is the one where the Ts are
  the least late after the CTs, by a draw, and one that the Ts can reach. The round of the half comes from the money of the Ts
  alone. What the Ts think of the money of the CTs comes from the rounds that the CTs lost (`foePoor`), as a player estimates it.
  A rounded number of it is fair play too (the owner, 2026-12-23), the exact one is not. In a rush no T stops for a contact for
  30 s, and 30% of the bots with a pistol bring a
  flashbang (10% in the first round of a half). There is no rush with a person in the team, for nobody can tell that person,
  and none on a retake server.
- With places to wait and no recorded formation, the Ts form pairs. The most eager players enter first.
  The others support them. A bot with the bomb at the start takes a support role. A person can have a
  support bot too. A spare T goes late (the lurker). The pairs prefer different ways in. The places are
  at least 320 units apart when there is room. The two places of a pair are chosen together, by the length of the way
  between them, so a pair does not stand on two floors. The support bot prefers a place behind its partner with
  a clear line between them. On the way it walks when its partner runs just ahead within 160 units.
  An urgent task, a fight or a clock under 30 s takes priority. A bot never waits for a missing partner.
- **New (2026-12-23): the AWP player has no partner.** With an odd number of bots in the pairs the T that has the AWP, or that will
  buy it in this round (`buy.js awpPlayer`), is the lurker: it waits away from the pairs and goes in 2 to 4 s after them. The
  carrier stays a support player.
- The support bot of a person looks every 2 s where that person is, and waits behind the place of the attack that they
  are at (`roles.js placeBeside`). It goes in when the person runs past its place to the site.
- At the planned time the first players add 0 to 0.5 s, support adds 1 to 2 s and the lurker adds 2 to 4 s.
  After the first kill they can leave early: the first player of a pair after 2 to 4 s, its partner 0.4 to 0.8 s
  after it, and the lurker after 6 to 8 s. The support of a person leaves after 2 to 8 s.
  A lone T keeps the original places and times.
- With the bomb on a person (a T that the brain does not drive) the plan follows that person: the site that they walk
  to becomes the plan's. "Walk to" is 500 units less of their way to it over five looks of a second, 300 more than to
  any other site, or a way of under 700. The places before the old site fall away, and each T goes in while the
  person's way to the site is at most 400 units longer than its own (`plan.js` followCarrier). A person who stands
  changes nothing.
- The nearest T goes the whole way to a dropped bomb, past the last floor of its way: touch takes the bomb, not a place
  near it. After 8 s of tries within 100 units and out of a fight the team leaves that bomb for the round: it lies
  where no player comes (`tactics.js` beyondReach). Another place of the bomb starts a new count.
- The carrier that plants stops for an enemy in its sight after its reaction. With under 5 s of the round left it
  plants to the end when the plant can end in time. A CT at the bomb with no time for a fight and a new start starts
  the defuse and holds its key too, when the defuse can end in time (2026-12-22).
- The carrier in the site plants once no enemy was seen or heard within 1000 units of it for 3 s, by itself or by
  its team. Alone, or with under 40 s of the round left, it plants at once. Until then it fights for the site
  (`tactics.js quietToPlant`). The players plant with most of the CTs dead, and win many rounds with no plant.

### 6.1 The plans of a map (an option)

`tools/strategies.js` mines the strategies that teams played on a map (docs/strategies.md), and a host can give
them to the brain as `map.plans` (spec 02). With them:

- At the round's start each team draws one plan, by its share of the rounds times the sum of 0.4 and the part of
  its rounds that it won (`plan.js WON_BASE`).
- Each T goes to a place of the formation and looks as its player looked. It leaves when its way to the site
  takes the time that is left until the plan's second of the first T in the site, and up to 2 s later (the lag of
  section 6: with it the Ts of the mined plans win 56.9% of 864 rounds of self-play, without it 61.0%). The bomb
  carrier waits too. A known enemy comes first, as always. With 30 s on the clock plus the way, every T goes.
- Each CT takes a place of the setup as its post, with the view of its player. The rotation is the same.
- A place moves to the nearest floor, within 200 units and 72 of height, that its side can walk to from its start
  and that is no bare end of a ladder. A place with no such floor is left out: its CT takes a post of the level,
  its T the place of a teammate. On de_nuke 14 places of the CT setups lie on a platform that the graph of
  csbih-player has no walk edges on.
- A T that comes no nearer to its place for 5 s gives it up and takes the place of the nearest teammate.
- Measured (docs/measures/2026-11-10-plans-and-feel.md): over all tests the plans give no sure gain and no sure
  loss of rounds. On de_inferno the Ts with a plan lose to the plain fatalbot: the five arrive at the same second
  by one way. The CT setups win fewer rounds than the posts of the level on de_dust2 and de_inferno. So the plans
  are an option of the hosts (`fatal-plans`, `--plans`), not the default.
- To come (csbih-player spec 12): the execute after the formation (the order of the entries, the trades, the
  grenades at its second), fakes, the retake together, the save of the guns at the end of a lost round.

### 6.1b The steps of a player that holds a place (`tactics.js restless`, `sites.js postSpots`)

- A CT at a post of the level, and a T at its waiting place, stands a drawn time on one floor (1.2 s in the
  middle, between 0.5 and 30 s) and then walks to another floor about the place.
- A floor about a place is within 176 units by plain steps of the graph, at the height of the place, not by a
  wall or on an edge, with a free straight walk from the place. About a post it sees a way in that the post sees;
  about a waiting place it is as hidden as the place.
- The run to the place is a run. The steps between the floors are a walk, and a CT keeps its view on the way in.
- An enemy in its sight in the last 1.5 s keeps the bot where it is. A shot that it hears does not.
- A bot that waits for a known enemy (at its post, where the contact found it, or in cover) and a T at its post
  after the plant step in the same way, with the view where the enemy comes into sight. A bot that waits plants
  its feet when a sign of that enemy is under 2 s old and within 700 units, on its own floor or in its sight. The floors about a cover are out of the
  enemy's sight; the floors about a post after the plant see what the post watches and have
  cover: nearly that of the post, or 0.8 of 2 (`tactics.js STEP_COVER`).
- **New (2026-12-24): the angles after a plant** (`angles.js`; the owner: the Ts cover as many angles as possible). A gate is a floor
  at which a CT comes within 800 units of the bomb by its way (`sites.js gatesOf`). The search goes out from the bomb, so it finds
  each way in and not only the shortest ones from the CT spawn. Two gates lie 250 units apart.
  - The team makes the choice in the frame, before any bot thinks: first the T with the shortest way to the bomb, which watches it, then
    the others by their way, one in a tick. The order of the commands does not count. A death, a wound, a T that leaves or one that
    comes back from another task starts a new choice at once, else each 2 s.
    A T without a post comes first, the one that watches the bomb before all. A T that does not get to its post gives it up, and
    nobody takes it again for this bomb.
  - The team reads the lines of all floors 300 to 1,200 units from the bomb once (`scan.js`), 250 lines in a tick of 10 ms. The first
    choice comes after 160 floors, and the next one at the end of the scan. The lines of the winner are read again: a door moves.
  - The team covers many angles by a share for each T, and not by open places: each gate that a T sees also sees it. A T takes the post
    whose main view, 40 degrees to each side, holds the most gates that no teammate has. A gate that a teammate has counts 5%. A gate
    that sees the T from outside its view costs 30%. A gate with a short way from the CT spawn counts more, and so does the one where
    the team expects the CTs.
  - A T claims only the gates in its main view. At the others it looks by turns, until a teammate has them: 1.5 to 3 s on the main view,
    0.6 to 1.4 s on each other one.
  - The Ts prefer 450 units to the bomb, and a line to it: the CTs must come to it. The first form of this rule paid a T for each gate in
    line. The Ts then stood far out and lost their fights one by one (docs/measures/2026-12-24-bomb.md).
  - A T can do without a line to the bomb: the recorded Ts have one in 16% to 19% of their time after a plant
    (docs/measures/2026-12-22-audit.md).
  - A T claims only the gates that the floor of its step sees. Floors that keep all of them come first.
  - A position within 300 units of a gate is rated lower, and the next step keeps clear of the gates too. The posts lie at least 250
    units apart when there is room, and the next steps 180 units.
  - The cover behind and at both sides counts. A lone T or a T with at most 30 health gives it more weight, and 40% of the weight to
    its angles: each angle that it sees also sees it. It steps as the others do: the recorded ones stand for 6 s or more in 0% to 7%
    of their time. Only the last T with at most 30 health stays at its post between contacts.
- **New (2026-12-24): the camp about a dropped bomb** (`camp.js`; the owner: CTs that saw it know of it and camp around the
  corners). It starts when two looks saw the bomb at one place, so not in its flight. 60% of the living CTs come, rounded, those with the shortest way, from
  up to 2,500 units. With two CTs or more one keeps the sites. Of the recorded CTs 51% to 58% are within 1,000 units of the bomb 5 to
  20 s after the sight.
  - A corner lies 200 to 900 units from the bomb and sees it. The team reads all such floors before the first choice. Out of the sight
    of the gates of the Ts comes first, the short ways most, then the cover, another angle to the bomb than the next CT, and the way.
  - It is a post like one of a site: the CT steps between floors about it, and it waits there for a known enemy.
  - A CT that does not get to its corner gives it up, also in an ambush, and nobody takes it again for this bomb.
- A T leaves a post that has no floor to step to and looks for another one, up to 4 times for a bomb.
- Each place has its own stand: a T that waits for an enemy still has its waiting place of the plan.
- **Free time** (`tactics.js freeGoal`): a round is the team's when no enemy is left alive after one lived, or
  when its clock ran out with no bomb down. Then a player runs to floors about it, with the knife out, and a run
  that can hop, hops. With the bomb down and no T alive, the CTs go for the bomb as before; once a teammate is at
  it, the others are free.
- Measured (docs/measures/2026-11-11-hold-and-route.md): before the first death of a round a CT stands in 35% of
  the steps of 2 s (90% before, the players 33%) and a T in 17% (63%, 16%); after it in 36% and 20% (50% and 29%
  before, the players 18% and 10%). Open: the floors are found inside a tick.

### 6.1c The long post of the AWP player (`sites.js longPosts`, `tactics.js postOf`)

- A CT with a sniper rifle takes a post of its site with a line of 800 to 1,600 units to the way of the attackers: at the
  start of the round, when it is in time, and at a rotation. A setup of the plan that comes from recorded rounds stays.
- The recorded CTs kill with the AWP at 1,145 units (the middle), and with a rifle at 625.
- Site A of de_nuke has two long posts only, and a defender is late at both. There the bot takes the post of the plan.

### 6.2 The buy of a team (`buy.js`)

- The first bot of a team that buys makes the call of the round from what the bots of the team have, as players
  say it before a round (`teamCall`). A teammate that no brain drives counts for nothing.
- A buy: all the bots but one at most hold a gun to keep (a rifle, a sniper rifle that is no Scout, the M249) or
  have the money of a full buy (the side's rifle and 1000).
- Else a force buy: always after a round that the team won (the frame's `round.score` tells it), and with a
  chance of 0.4 after one that it lost. The draw is the team's own stream.
- Else a save.
- In a buy or a force buy each bot takes the best that its money gives: the rifle of its side, the lesser rifle,
  a submachine gun (each with its ammo and a vest), or a vest and a better pistol. A bot with a lesser primary
  changes it for the rifle.
- With pistols and a rush (section 6) some bots buy a flashbang first (`RUSH_FLASH`).
- In a save a bot spends only when it holds a gun to keep, or has the money of two buys.
- **One bot of each team buys the AWP in a full buy** (the ruling of the owner of 2026-12-22; `buysAwp`). In a force, in a
  save, in a pistol round and beside a teammate who has an AWP, no bot buys one. The bot needs the money for the AWP, its
  ammo and a vest. The same bot stays the AWP player while it can pay (`team.awper`), as the recorded holder has the AWP
  again in 91% of the next full rounds. Else the bot with the most money takes over, and with the same money the lower id. The
  choice is made again when a bot buys, until one has bought the AWP: a bot that cannot buy now, one that got a rifle, or a person
  who took an AWP changes it.
- A bot buys a grenade only of a kind that its side has a lineup for on the map (section 7): it throws no other.
- Measured (docs/measures/2026-11-11-economy.md): the buys of a team by the result of the round before lie 11
  points from the recorded teams' (28 points before, for the CTs). Not built: the hand-over of a gun to a
  teammate, and the pick-up of a gun from the floor.

### 6.3 The route of a recorded player (`route.js`)

For a replay: a bot that plays on for a recorded player can get that player's route at its join (spec 02).

- On the route the bot walks to the place of the route a moment ahead, at the route's pace: it runs when it is
  behind, walks where the player walked, stands where the player stood, and jumps where the track rises as a
  jump. Its view is the player's view, and it holds the gun that the player held. Where the player stood at a
  place that the bot's box does not reach, the bot stands after 0.4 s with no step nearer.
- Off the route by 300 units, or with no progress for 1 s, it walks back by the graph to the first place of the
  route ahead that the graph reaches. A walk back that finds no such place ends the route, and so does the fourth
  walk back of the round.
- **Each bot leaves its route by what it meets itself**, for the rest of the round: it reacted to an enemy in its
  sight, it was hit, it heard an enemy within the hearing distance of its profile (350 units), the recording of its
  player ended, it carries a bomb
  that its player did not carry, or (after a plant) it is a CT, or a T whose route is over 1500 units from the
  bomb. No count of the dead and no event of a teammate ends a route (the owner's rule of 2026-11-11).
- With the C4 in the hand of the route, in a site, the carrier plants.
- Not built: the grenades of the player at their seconds.

## 7. Grenades (`throws.js`, `grenades.js`)

### 7.1 The throw on the run (`throws.js`), the default (2026-12-22)

The owner wants grenades when the bots know how and when to throw them, as the recorded players do. So each rule here comes
from the recorded throws (docs/measures/2026-12-22-grenades.md). A bot buys and throws the HE and the flashbang.

- **When.** A throw has one of two reasons. *An answer:* the team called an enemy at most 5 s ago, and the bot has no line to
  that place. *A meeting:* before the first contact, the burst comes where the enemy is at that second.
- **Where a CT meets the Ts.** `waysIn` (`sites.js`) gives the floors of each way of the attackers, with the second of their
  run at each floor. The front is where a defender is as early as an attacker. The burst comes on the way, or just behind
  the front once the Ts wait there: an HE best 1.4 s after the run of the Ts gets there, a flashbang at that second.
- **Where a T meets the CTs.** At the posts of the site of the plan, once the CTs can be there.
- **How.** The bot flies a fan of 24 throws from its place at the release and takes the burst that is worth the most: an HE
  within 200 units of the place, a flashbang in sight of the place and not in the sight of the bot. The grenade comes out,
  the view turns with 300 degrees a second at most, and the feet keep their way. A bot that stands stays still for the throw.
- **When not.** An enemy in sight in the last 1.5 s or called within 600 units, a hit, the white of a flashbang, a fight, a bomb
  task, an empty or loading gun, or a free line to an empty place. The bot looks for danger until the pin comes out. An enemy
  in sight brings the gun back after that too.
- **The last look.** At the release the bot flies the throw with the step of the engine. When the burst lies over 160 units from
  the
  chosen place, an HE goes off within 380 units of the bot, or a teammate stands in the way of the grenade, it holds the grenade,
  and puts it away after 1.2 s. After the key went up nothing takes the throw back.
- **What the team hears.** Each throw, once the count shows it after the key went up (`flew`, 0.3 s at most for a real server), in
  a fight too; and the live grenade that falls from a bot that dies with the pin out (`dropThrow`). When the bot dies in the time
  before the server answers, the team hears of both places. When the server answers late, the bot flies the throw again from where it
  is then, for the grenade left further on.
- **The own team.** No HE goes off within 380 units of a teammate, and no flashbang within 1,100 units in its sight. A teammate
  counts where it stands and where its run takes it. The bot looks at this once more at the release, with the step of the
  engine. A bot waits for the burst of an HE of its team on its way, its own HE too (`waitsForBurst`). Two throws of one kind go
  350 units or 6 s
  apart.
- **The smoke of a rush** (2026-12-23; `throws.js smokeAim`). In the first 18 s of a rush a T throws its smoke at the line between a
  post of the site and a way in that the post watches, 260 units from the post. Of the fan it takes the throw whose cloud
  cuts the most of these lines. The recorded smokes of a rush lie 260 units from a post and 291 from a way in, 5 s before the
  Ts are at the site. A quarter of the bots buy a smoke for a rush (`buy.js RUSH_SMOKE`). In all other rounds the smoke
  grenade is open.

### 7.2 The flight and the lineups (`grenades.js`), an option

- The throw of the game: the view bent 10 degrees up, a speed of (90 - pitch) x 6 up to 750, plus the thrower's
  own speed (`throwOf`). The flight goes through `traceLine`, with the bounce off the normal of each hit.
- `solveThrow` finds the yaw and the pitch of a standing throw that lands at a point.
- A lineup of a map (`map.lineups`, spec 02) gives where a grenade of a player went off. The recorded velocity is
  no help: most throws were made on the run or in a jump. The bot solves its own standing throw from the recorded
  start to the same end, once a map. About half of the lineups have such a throw.
- A bot takes one lineup a round, within 700 units of its way, and not at a place where teammates stand near the
  end of the flight. Teammates turn their view away from a flashbang of the team in the air (`flashToAvoid`).
- Measured: with the lineups fatalbot wins fewer rounds against the reference bots. The stop for the throw costs
  more than the grenade gives while no plan times it. So the lineups are an option of the hosts (`fatal-nades`,
  `--nades`), not the default.
- To come: the throw at the second of the team's plan, and the turn away from an enemy's flashbang (`frame.grenades`).

## 8. What the brain does not do yet

- It does not shoot a vent or a window open on its way.
- It drops no gun for a teammate (audit of 2026-12-22, E3) and throws a smoke grenade only in a rush (section 7.1).
- The Ts choose their site at the start and do not change it for what they learn (T16).
- Maps with no bomb: the bots hold and look about.
