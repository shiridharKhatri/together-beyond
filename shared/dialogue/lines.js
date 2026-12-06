/**
 * Everything Luna and Sol can say outside the story scenes. Each entry is "words|mood".
 *   Luna: precise, dry, braver than she sounds.   Sol: warm, silly, talks to plants.
 * A trailing "/ say:" part gives the voice a different spelling from the subtitle.
 * A line that is only a sound is written in (parentheses): laughs, gasps, effort.
 * Moods: calm warm soft happy excited proud tease wow scared sad effort shy sleepy. They steer both the voice and the face.
 *
 * Add lines freely, then run `npm run voices`. Only new or changed lines are generated.
 */
export const LINES = {
  // ---------------------------------------------------------------- the body
  jump: { luna: ['(hup)|effort', '(hah)|effort', 'Up!|happy', 'Hop!|happy'], sol: ['(hup)|effort', '(hyah)|effort', 'Boing!|happy', 'Hop!|happy'] },
  leap: { luna: ['Long one!|excited', 'Don\'t look down!|scared', '(gasp)|wow'], sol: ['Wheee! / say:Weeee!|excited', 'I\'m a bird!|excited', 'Here I go!|excited'] },
  landHard: { luna: ['Oof.|effort', 'Ow. Dignity.|effort', 'I meant to do that.|calm'], sol: ['Oof!|effort', 'Knees! My knees!|effort', 'The ground is very fond of me.|tease'] },
  falling: { luna: ['Oh no, oh no, oh no!|scared', 'Not good, not good!|scared', '(yelp)|scared'], sol: ['Whoaaaa!|scared', 'This is a lot of down!|scared', '(yelp)|scared'] },
  bounce: { luna: ['(squeal)|excited', 'Again! I mean, how undignified.|tease', 'It tickles!|happy'], sol: ['Yahoo!|excited', 'Thank you, mushroom!|happy', 'Again, again!|excited'] },
  swimIn: { luna: ['Cold. Oh, that\'s lovely and cold.|happy', 'My boots are lakes now.|calm', 'At least it\'s clean.|calm'], sol: ['Cold, cold, cold!|scared', 'It\'s in my ears!|scared', 'I\'m a turnip in a soup!|tease'] },
  swimOut: { luna: ['Nobody look at my hat.|shy', 'Drip, drip. Very heroic.|tease'], sol: ['I squelch when I walk. Listen!|happy', 'Dry land! I missed you!|happy'] },
  climbStart: { luna: ['Hand, foot. Hand, foot.|effort', 'Steady, now.|effort', 'Up we go.|calm'], sol: ['Nice strong vines. Well done, you.|warm', 'Up, up, up!|effort', 'Like climbing a very tall friend.|happy'] },
  climbTop: { luna: ['There. Easy.|proud', 'Oh, what a lovely view.|wow', 'Phew. We made it.|effort'], sol: ['Top of the world!|excited', 'I could see my house, if I had one!|happy', 'Phew! My arms are noodles.|effort'] },
  sprint: { luna: ['Keep up, Sol!|tease', 'Race you!|excited', 'You\'re slowing down!|tease'], sol: ['Race you!|excited', 'Last one there is a soggy leaf!|excited', 'Run, run, run!|excited'] },
  respawn: { luna: ['Let\'s never speak of that.|shy', 'The river and I disagree.|calm', 'I\'m fine. I\'m fine. I\'m soaked.|calm'], sol: ['Let\'s not do that again.|shy', 'Did I win?|tease', 'The river tickled me. Then it threw me.|calm'] },
  respawnOther: { luna: ['Sol! Are you all right?|scared', 'Don\'t scare me like that.|soft', 'Less falling, please.|warm'], sol: ['Luna! You okay?|scared', 'I nearly jumped in after you!|scared', 'Maybe a bit more to the left next time?|warm'] },

  // ---------------------------------------------------------------- looking around
  idle: { luna: ['Listen. You can hear the roots drinking.|soft', 'I like it here. Don\'t tell anyone.|soft', 'Are we resting, or are we lost?|tease', 'The light keeps changing its mind.|calm', 'I counted four kinds of green. No, five.|calm'],
    sol: ['Hello, fern. Hello, other fern.|happy', 'If I stand still long enough, I might sprout.|tease', 'My leaf is pointing north. Or it\'s just windy.|calm', 'Do you think trees nap?|calm', 'I could stay here until lunch. Or the one after.|warm'] },
  lonely: { luna: ['Sol? Where did you wander off to?|calm', 'It\'s too quiet without you chattering.|soft', 'Come back where I can see you.|warm'], sol: ['Luna? Where are you, Luna?|calm', 'I told a joke and nobody groaned. Where are you?|sad', 'Wait for me! Or I\'ll wait for you!|warm'] },
  reunited: { luna: ['There you are.|warm', 'I was about to send a search party. Of one.|tease', 'Don\'t do that. I was counting.|soft'], sol: ['There you are!|excited', 'Found you! Best thing I\'ve found all day.|happy', 'I missed you for a whole minute!|happy'] },

  // ---------------------------------------------------------------- powers
  freeze: { luna: ['Hold still.|calm', 'Be ice.|calm', 'Hush, now. Sleep.|soft', 'Frost!|effort'] },
  crystal: { luna: ['Wake up, little star.|soft', 'Shine for me.|warm', 'Let there be. You know. Light.|tease'] },
  reveal: { luna: ['I see you, hiding there.|soft', 'Show me.|calm', 'Old words, come out.|soft'] },
  slow: { luna: ['Slowly. Slowly.|soft', 'Easy, now. Breathe.|soft', 'Not so fast.|tease'] },
  grow: { sol: ['Up you get!|happy', 'Grow, grow, grow!|excited', 'Good morning, sleepyhead!|warm', 'Stretch those roots!|happy'] },
  power: { sol: ['Come on, old friend.|warm', 'Warm hands, warm heart, warm engine!|happy', 'Wakey wakey!|excited', 'And, spark!|effort'] },
  castFar: { luna: ['Too far. I need to be closer.|calm', 'My cold doesn\'t carry that far.|calm'], sol: ['Too far for me!|calm', 'My glow ran out halfway.|sad'] },
  refused: { luna: ['Not yet. Something\'s missing.|calm', 'It won\'t listen. Not yet.|calm'], sol: ['Hmm. It\'s not ready.|calm', 'It says no. Politely.|tease'] },
  admire: { luna: ['That was beautiful, Sol.|warm', 'Show-off.|tease', 'You really do talk to them, don\'t you?|soft'], sol: ['Ooh! Do it again!|wow', 'That gives me goosebumps. Cold ones!|happy', 'You\'re amazing, you know that?|warm'] },
  thaw: { luna: ['It\'s melting! Move!|scared', 'My ice is tired. So am I.|calm'], sol: ['The ice is going! Hurry!|scared', 'Drippy floor! Drippy floor!|scared'] },

  // ---------------------------------------------------------------- puzzles
  pickup: { luna: ['It\'s heavier than it looks.|effort', 'I\'ve got it. Mind your toes.|effort'], sol: ['Come here, you big lump.|effort', 'Oof. You need to eat less, stone.|effort'] },
  drop: { luna: ['Down you go.|calm', 'There. Stay.|calm'], sol: ['Phew! Sit. Good rock.|happy', 'There you go, little guy.|warm'] },
  lever: { luna: ['Something moved.|calm', 'I do like a good lever.|happy'], sol: ['Clunk! I love that noise.|happy', 'What does this one do? Oh, that!|wow'] },
  wrong: { luna: ['No. That was the wrong one.|calm', 'Start again. Read them in order.|calm'], sol: ['Oops. Sorry, stones.|shy', 'That was a grumpy noise.|sad'] },
  rune: { luna: ['Yes. That one. Keep going.|warm', 'It\'s singing.|wow'], sol: ['Ooh, it hummed at me!|wow', 'That\'s one happy stone!|happy'] },
  solved: { luna: ['We did it. Together.|proud', 'See? We\'re good at this.|proud', 'I knew it would work. Mostly.|tease', 'Yes! Ahem. Good.|excited'], sol: ['We did it!|excited', 'High five! Wait, no, hug! Wait, both!|excited', 'Nobody does that like us!|proud', 'Ha! Take that, old machine!|excited'] },
  solvedReply: { luna: ['I couldn\'t have done it alone.|warm', 'Good work, Sol.|warm', 'Come on, before you start dancing.|tease'], sol: ['You were brilliant!|warm', 'I\'m doing a little dance inside.|happy', 'We\'re the best team ever!|excited'] },
  checkpoint: { luna: ['A lantern. We\'re safe here.|warm', 'Rest a moment. The light remembers us.|soft'], sol: ['Hello, lantern! Toasty!|happy', 'Warm light! My favourite kind!|happy'] },
  memory: { luna: ['Someone left this for us.|soft', 'There\'s writing here.|wow'], sol: ['Ooh, I found something!|excited', 'Luna, look at this!|wow'] },
  // one nudge per objective, said when the two of them have been stuck for a while
  hint0: { luna: ['That plate by the wall. If I stand on it, something has to give.|calm'], sol: ['If Luna can hold my gate open, I can wake that root on the other side.|calm'] },
  hint1: { luna: ['The alcove is dark. I could light that crystal.|calm'], sol: ['We need something heavy. That round stone has good shoulders.|calm'] },
  hint2: { luna: ['I\'ll freeze the river. Then your root has something to hold.|calm'], sol: ['I can grow a bridge, but it needs ice to lean on.|calm'] },
  hint3: { luna: ['One of those platforms is far too fast. I can talk it down.|calm'], sol: ['That old engine just needs a warm hand.|calm'] },
  hint4: { luna: ['The geyser. Frozen, it would make a lovely step.|calm'], sol: ['Those little buds want to be big mushrooms. I can feel it.|calm'] },
  hint5: { luna: ['I can make the wall show its runes. You touch the stones to match.|calm'], sol: ['Read me the wall, Luna, and I\'ll say hello to each stone in order.|calm'] },
  hint6: { luna: ['The lift needs both of us. Crystal for me, engine for you.|calm'], sol: ['Everybody on! You light yours, I\'ll warm mine.|happy'] },
  hint7: { luna: ['Let me part the water first. Then we fill the pool, and I hold it.|calm'], sol: ['You stop the waterfall, I\'ll wake the pump. Then, quick, freeze it!|calm'] },
  hint8: { luna: ['On the same breath, Sol. Crystal and root together.|soft'], sol: ['Ready when you are. Same breath, same beat.|warm'] },
  hint9: { luna: ['I\'ll slow the stone. You light the engine while it\'s calm.|calm'], sol: ['When it slows down, I\'ll wake the engine. Just say when.|calm'] },
  hint10: { luna: ['Give me your hand, and don\'t let go.|soft'], sol: ['Hold my hand, Luna. Right here, by the tree.|soft'] },

  // ---------------------------------------------------------------- asking the partner
  ask_hands: { luna: ['Hold my hand? For balance. Only balance.|shy', 'May I hold your hand?|soft'], sol: ['Can I hold your hand?|shy', 'Hand, please!|happy'] },
  ask_hug: { luna: ['I could allow a hug. If you like.|shy', 'Come here, you.|warm'], sol: ['Hug? Hug. Hug!|excited', 'I think you need a hug. Or I do.|warm'] },
  ask_kiss: { luna: ['Hold still a moment.|shy', 'You have something on your cheek. Nearly.|tease'], sol: ['Can I give you a little kiss?|shy', 'Close your eyes!|shy'] },
  ask_dance: { luna: ['Do you dance?|shy', 'One dance. Then we save the world.|tease'], sol: ['Dance with me!|excited', 'My feet want to dance. Do yours?|happy'] },
  ask_highfive: { luna: ['Up here. Don\'t miss.|tease', 'High five?|happy'], sol: ['High five!|excited', 'Gimme five!|excited'] },
  ask_celebrate: { luna: ['I think this deserves a small fuss.|happy', 'All right. Let\'s celebrate.|happy'], sol: ['Party time!|excited', 'We have to celebrate!|excited'] },
  ask_sit: { luna: ['Sit with me a while.|soft', 'My feet are on strike. Sit down?|tease'], sol: ['Come and sit with me!|warm', 'This is a very good patch of grass.|warm'] },
  ask_piggyback: { luna: ['Climb on. I\'m stronger than I look.|tease', 'Hop on, before I change my mind.|tease'], sol: ['All aboard the Sol express!|excited', 'Hop on my back!|happy'] },
  ask_carry: { luna: ['Let me carry you for once.|warm', 'Up you come. Don\'t wriggle.|tease'], sol: ['May I carry you, my lady?|tease', 'I\'ll carry you! Really!|happy'] },
  ask_climb: { luna: ['Here. I\'ll help you up.|warm', 'Foot in my hands. Trust me.|calm'], sol: ['Need a lift?|happy', 'I\'ll give you a boost!|happy'] },
  ask_catch: { luna: ['Jump. I\'ll catch you.|warm', 'I promise I won\'t step aside.|tease'], sol: ['Jump! I\'ve got you!|excited', 'My arms are open! They\'re very good arms!|warm'] },
  yes: { luna: ['Yes.|warm', 'I\'d like that.|shy', 'Oh, all right.|tease', 'Of course.|warm'], sol: ['Yes!|excited', 'Yes, please!|excited', 'I thought you\'d never ask!|happy', 'Always!|warm'] },
  no: { luna: ['Not just now.|calm', 'Later. Promise.|warm'], sol: ['Maybe in a bit?|calm', 'Not right now. But soon!|warm'] },
  letdown: { luna: ['That\'s all right.|soft', 'Another time, then.|calm'], sol: ['Okay! No problem!|warm', 'I\'ll ask again when I\'m less sticky.|tease'] },

  // ---------------------------------------------------------------- doing things together
  hands: { luna: ['Your hand is so warm.|soft', 'Don\'t swing them so high. Oh, go on, then.|tease', 'This is nice.|soft'], sol: ['Your hand is so cold! I like it.|happy', 'Swing, swing, swing!|happy', 'Left, right, left. Hey, we match!|happy'] },
  hug: { luna: ['Mmm. You smell like moss.|soft', 'Just a little longer.|soft', 'You\'re squashing my hat. I don\'t mind.|warm'], sol: ['Best hug in the whole forest.|warm', 'Squeeze!|happy', 'I\'m never letting go. Okay, in a minute.|warm'] },
  kissed: { luna: ['Oh!|shy', 'My face is warm. Why is my face warm?|shy', '(giggle)|shy'], sol: ['Oh! Wow.|shy', 'I\'m never washing this cheek!|excited', '(giggle)|shy'] },
  kissing: { luna: ['There. All better.|shy', 'For luck.|tease'], sol: ['Got you, right on the cheek!|happy', 'That one\'s for being you.|warm'] },
  dance: { luna: ['One, two, three. You\'re leading? I\'m leading.|tease', 'Where did you learn that?|wow', 'Spin me! Not that fast!|excited', '(giggle)|happy'], sol: ['And turn! And, ow, my foot. And turn!|happy', 'We\'re good at this!|excited', 'Left foot! Other left foot!|happy', '(laugh)|happy'] },
  highfive: { luna: ['Perfect.|proud', 'Ha! Got it.|happy'], sol: ['Yeah!|excited', 'Yes! Right in the middle!|excited'] },
  celebrate: { luna: ['Woo! I said woo. Out loud.|excited', 'We\'re unstoppable!|excited', '(laugh)|happy'], sol: ['Woohoo!|excited', 'Who\'s the best? We\'re the best!|excited', '(laugh)|happy'] },
  sitDown: { luna: ['Ahh. That\'s better.|soft', 'Mind the hat.|calm'], sol: ['Ahh. Grass.|warm', 'Scoot closer!|happy'] },
  carrying: { luna: ['You weigh as much as a small cottage.|effort', 'Hold on tight.|effort', 'Are you wearing my hat?|tease'], sol: ['Choo choo!|excited', 'Light as a dandelion!|happy', 'Where to, captain?|happy'] },
  carried: { luna: ['I could get used to this.|soft', 'Mind that branch! Mind that other branch!|scared', 'Onward, noble steed.|tease'], sol: ['Faster, faster!|excited', 'I can see everything from up here!|wow', 'I\'m so tall!|excited'] },
  setDown: { luna: ['Down you get.|effort', 'My back would like a word with you.|tease'], sol: ['Last stop! Everybody off!|happy', 'Phew! Landed safely!|effort'] },
  boosting: { luna: ['And, up!|effort', 'Push!|effort'], sol: ['And, heave! Up you go!|effort', 'One, two, three, jump!|effort'] },
  thanks: { luna: ['Thank you, Sol.|warm', 'What would I do without you?|soft'], sol: ['Thanks, Luna!|happy', 'You\'re the best!|happy'] },
  caught: { luna: ['Got you. I always will.|warm', 'See? I said I would.|proud'], sol: ['Gotcha!|excited', 'Caught you! Best catch ever!|excited'] },
  caughtMe: { luna: ['You actually caught me.|wow', '(gasp)|wow', 'Again? No. Never again. Maybe once.|tease'], sol: ['You caught me!|excited', 'My hero!|happy', '(laugh)|excited'] },

  // ---------------------------------------------------------------- messages and emotes
  wave: { luna: ['Hello, you.|warm', 'Over here.|happy'], sol: ['Hi! Hi, hi, hi!|excited', 'Hello, Luna!|happy'] },
  cheer: { luna: ['Yes! Well done!|excited', 'Bravo!|happy'], sol: ['Yay!|excited', 'Hip hip, hooray!|excited'] },
  laugh: { luna: ['(giggle)|happy', '(laugh)|happy', '(chuckle)|tease'], sol: ['(laugh)|happy', '(giggle)|happy', '(chuckle)|tease'] },
  danceAlone: { luna: ['Nobody\'s watching. Good.|shy'], sol: ['Solo! Get it? Sol, oh!|tease'] },
  say0: { luna: ['Over here!|happy'], sol: ['Over here!|excited'] }, say1: { luna: ['Wait for me.|calm'], sol: ['Wait for me!|happy'] }, say2: { luna: ['Are you ready?|warm'], sol: ['Ready?|happy'] }, say3: { luna: ['Now!|excited'], sol: ['Now!|excited'] },
  say4: { luna: ['Your turn.|warm'], sol: ['Your turn!|happy'] }, say5: { luna: ['Nice one!|happy'], sol: ['Nice one!|excited'] }, say6: { luna: ['Look at this.|wow'], sol: ['Look at this!|wow'] }, say7: { luna: ['Let\'s try again.|warm'], sol: ['Try again! We\'ve got this!|warm'] },
  mark: { luna: ['Over there.|calm', 'Look there.|calm'], sol: ['There! See it?|happy', 'Ooh, over there!|happy'] },
};

/** Little conversations. `at` is a zone, `sit` happens while sitting together, `hands` while walking hand in hand, `any` fills a long quiet stretch. */
export const CHATS = {
  zoneMeet: { at: 'meet', lines: [['sol', 'That pond looks like it\'s keeping a secret.|calm'], ['luna', 'Most ponds are. It\'s usually frogs.|tease']] },
  zoneGate: { at: 'gate', lines: [['sol', 'Whoever built this really liked doors.|happy'], ['luna', 'Or really didn\'t like visitors.|calm']] },
  zoneRiver: { at: 'river', lines: [['luna', 'Listen. The river\'s humming.|wow'], ['sol', 'It\'s a bit flat.|tease'], ['luna', 'Sol. Rivers can\'t be flat.|tease'], ['sol', 'This one is very flat. That\'s why we can cross it!|happy']] },
  zoneGorge: { at: 'gorge', lines: [['luna', 'Don\'t look down.|scared'], ['sol', 'I looked down.|scared'], ['luna', 'And?|calm'], ['sol', 'It goes all the way to the bottom.|wow']] },
  zoneGrove: { at: 'grove', lines: [['sol', 'Mushrooms! Big ones! Luna, they\'re taller than us!|excited'], ['luna', 'Everything\'s taller than us, Sol.|tease']] },
  zoneLift: { at: 'lift', lines: [['sol', 'Do you think it remembers how to go up?|calm'], ['luna', 'Let\'s ask it nicely. And then hold on.|warm']] },
  zoneFalls: { at: 'falls', lines: [['sol', 'I can\'t hear myself think!|happy'], ['luna', 'Enjoy the rest.|tease']] },
  zoneBasin: { at: 'basin', lines: [['luna', 'The crystals are breathing. See how they dim?|wow'], ['sol', 'I\'m holding mine. My breath, I mean.|soft']] },
  zoneGlade: { at: 'glade', lines: [['sol', 'It\'s so quiet. Even the wind took its shoes off.|soft'], ['luna', 'That\'s the nicest thing you\'ve ever said.|soft']] },
  sitStars: { sit: true, lines: [['luna', 'When this is over, where will you go?|soft'], ['sol', 'Wherever there\'s dirt. And you, if you\'re free.|shy'], ['luna', 'I might be free.|shy']] },
  sitCold: { sit: true, lines: [['sol', 'Are your hands always cold?|calm'], ['luna', 'Always. Are yours always warm?|calm'], ['sol', 'Always. So together we\'re just right.|warm'], ['luna', 'Like tea.|happy']] },
  sitName: { sit: true, lines: [['sol', 'I named that rock.|calm'], ['luna', 'Of course you did.|warm'], ['sol', 'Don\'t you want to know what I named it?|happy'], ['luna', 'Is it Luna?|tease'], ['sol', 'It\'s a very good rock.|shy']] },
  sitBrave: { sit: true, lines: [['luna', 'I was frightened, you know. Before I heard your voice.|soft'], ['sol', 'Me too. So I talked louder.|soft'], ['luna', 'I noticed.|warm']] },
  handsCount: { hands: true, lines: [['sol', 'If I squeeze once, it means look at that.|happy'], ['luna', 'And twice?|calm'], ['sol', 'Twice means look at that, but faster!|excited']] },
  handsWarm: { hands: true, lines: [['luna', 'My fingers have gone warm.|wow'], ['sol', 'Should I let go?|calm'], ['luna', 'Don\'t you dare.|shy']] },
  anySnack: { any: true, lines: [['sol', 'I\'d trade this whole scarf for a sandwich.|sad'], ['luna', 'You\'d be cold.|calm'], ['sol', 'I\'d be full and cold.|tease']] },
  anyHat: { any: true, lines: [['sol', 'What do you keep under that hat?|calm'], ['luna', 'My head, mostly.|tease'], ['sol', 'Knew it.|happy']] },
  anyJoke: { any: true, lines: [['sol', 'What did the big flower say to the little flower?|happy'], ['luna', 'Please, no.|calm'], ['sol', 'Hi there, bud!|excited'], ['luna', '(giggle)|happy']] },
  anyMoss: { any: true, lines: [['luna', 'You\'ve been petting that moss for a while.|tease'], ['sol', 'It\'s very soft. It asked me to.|warm'], ['luna', 'Moss can\'t ask.|calm'], ['sol', 'Not with that attitude.|tease']] },
};

/** When a trigger may speak. p: priority (0 chatter .. 5 story). wait: seconds before the same trigger again, for either speaker. odds: chance to speak at all. */
export const RULES = {
  jump: { p: 1, wait: 5, odds: 0.3, local: true }, leap: { p: 1, wait: 14, odds: 0.55, local: true }, landHard: { p: 2, wait: 8, odds: 0.9, local: true },
  falling: { p: 3, wait: 8 }, bounce: { p: 1, wait: 9, odds: 0.7 }, swimIn: { p: 1, wait: 25 }, swimOut: { p: 0, wait: 40, odds: 0.6 }, climbStart: { p: 1, wait: 25, odds: 0.8 }, climbTop: { p: 1, wait: 25 }, sprint: { p: 0, wait: 45, odds: 0.8 }, respawn: { p: 3, wait: 6 }, respawnOther: { p: 3, wait: 12, odds: 0.7 },
  idle: { p: 0, wait: 45 }, lonely: { p: 0, wait: 60 }, reunited: { p: 1, wait: 60 },
  freeze: { p: 2, wait: 5, odds: 0.75 }, crystal: { p: 2, wait: 5, odds: 0.8 }, reveal: { p: 2, wait: 5, odds: 0.85 }, slow: { p: 2, wait: 5, odds: 0.85 }, grow: { p: 2, wait: 5, odds: 0.75 }, power: { p: 2, wait: 5, odds: 0.85 }, castFar: { p: 1, wait: 15 }, refused: { p: 2, wait: 10 }, admire: { p: 1, wait: 50, odds: 0.5 }, thaw: { p: 2, wait: 25, odds: 0.7 },
  pickup: { p: 2, wait: 8 }, drop: { p: 1, wait: 12, odds: 0.6 }, lever: { p: 2, wait: 8 }, wrong: { p: 3, wait: 6 }, rune: { p: 2, wait: 6, odds: 0.7 }, solved: { p: 3, wait: 4 }, solvedReply: { p: 3, wait: 4 }, checkpoint: { p: 2, wait: 20 }, memory: { p: 3, wait: 2 }, hint: { p: 2, wait: 70 },
  ask: { p: 4, wait: 0 }, yes: { p: 4, wait: 0 }, no: { p: 4, wait: 0 }, letdown: { p: 4, wait: 0 }, hands: { p: 2, wait: 25 }, hug: { p: 4, wait: 0 }, kissed: { p: 4, wait: 0 }, kissing: { p: 4, wait: 0 }, dance: { p: 2, wait: 6 }, highfive: { p: 4, wait: 0 }, celebrate: { p: 4, wait: 0 }, sitDown: { p: 3, wait: 0 }, carrying: { p: 2, wait: 14 }, carried: { p: 2, wait: 14 }, setDown: { p: 3, wait: 0 }, boosting: { p: 4, wait: 0 }, thanks: { p: 3, wait: 0 }, caught: { p: 4, wait: 0 }, caughtMe: { p: 4, wait: 0 },
  wave: { p: 3, wait: 1 }, cheer: { p: 3, wait: 1 }, laugh: { p: 3, wait: 1 }, danceAlone: { p: 2, wait: 10 }, say: { p: 4, wait: 0 }, mark: { p: 2, wait: 4 }, chat: { p: 0, wait: 0 }, story: { p: 5, wait: 0 },
};
export const ruleOf = (t) => RULES[t] ?? RULES[t.replace(/(_.*|\d+)$/, '')] ?? { p: 0, wait: 30 };
const parse = (s) => { const [words, mood = 'calm'] = s.split('|'), [text, say] = words.split(' / say:'); return { text: text.trim(), say: say?.trim(), mood }; };
const other = { luna: 'sol', sol: 'luna' };

/** Chapter 1 keeps its original ids; later chapters' scenes share names like "intro", so theirs carry the chapter. */
const own = (level) => level.id && level.id !== 'forgotten-forest';
export const sceneLine = (level, scene, shot) => `scene.${own(level.json ?? level) ? `${(level.json ?? level).id}:` : ''}${scene}.${shot}`;
/** The voice pack a chapter's own story lines go in, so one chapter never downloads another's. */
export const storyPack = (level) => (own(level.json ?? level) ? `story-${(level.json ?? level).id}` : 'story');
/** Every line as one flat table: id -> {id, who, text, say, mood, group}. Story scenes and found memories come from the level. */
export function allLines(source) {
  const level = source.json ?? source, story = storyPack(level);
  const out = new Map(), put = (id, who, s, group) => out.set(id, { id, who, group, ...(typeof s === 'string' ? parse(s) : s) });
  for (const [t, by] of Object.entries(LINES)) for (const [who, list] of Object.entries(by)) list.forEach((s, i) => put(`${t}.${who[0]}${i}`, who, s, /^(ask_|yes|no$|letdown|hands|hug|kiss|dance$|highfive|celebrate|sitDown|carr|setDown|boosting|thanks|caught)/.test(t) ? 'partner' : /^(hint|solved|wrong|rune|lever|pickup|drop|checkpoint|memory|castFar|refused|thaw|freeze|crystal|reveal|slow|grow|power|admire)/.test(t) ? 'puzzle' : 'body'));
  for (const [id, c] of Object.entries(CHATS)) c.lines.forEach(([who, s], i) => put(`chat.${id}.${i}`, who, s, c.sit || c.hands ? 'partner' : 'talk'));
  const moods = level.voiceMoods ?? {};
  for (const e of level.entities) if (e.type === 'story') e.lines.forEach(([who, text], i) => put(`story.${e.id}.${i}`, who, { text, mood: moods[`${e.id}.${i}`] ?? 'soft' }, story)); else if (e.type === 'collectible') for (const who of ['luna', 'sol']) put(`read.${e.id}.${who[0]}`, who, { text: e.text, mood: 'soft' }, story);
  for (const c of level.cinematics) c.shots.forEach((s, i) => { if (s.caption) put(sceneLine(level, c.id, i), s.voice ?? 'luna', { text: s.caption, mood: 'soft', narrate: true }, story); });
  return out;
}
export { other as otherChar };
