import type { DialogueScript, ScriptAction } from '../types';

function requireAllFlags(
  flags: readonly string[],
  ifTrue: ScriptAction[],
  ifFalse: ScriptAction[],
): ScriptAction {
  let acc = ifTrue;
  for (let i = flags.length - 1; i >= 0; i--) {
    acc = [{ type: 'check_flag', flag: flags[i], ifTrue: acc, ifFalse }];
  }
  return acc[0];
}

function makeBrineySailChoices(): ScriptAction {
  return {
    type: 'choice',
    prompt: 'MR. BRINEY: Where shall we set sail today?',
    options: [
      {
        label: 'ROUTE 104',
        actions: [
          { type: 'dialogue', lines: ['Aye-aye! Anchors aweigh for ROUTE 104!'] },
          { type: 'fade', kind: 'out', ms: 250 },
          { type: 'warp', mapId: 'route_104', x: 7, y: 27, facing: 'up' },
          { type: 'fade', kind: 'in', ms: 250 },
        ],
      },
      {
        label: 'DEWFORD TOWN',
        actions: [
          { type: 'dialogue', lines: ['Aye-aye! Full speed ahead to DEWFORD TOWN!'] },
          { type: 'fade', kind: 'out', ms: 250 },
          { type: 'warp', mapId: 'dewford_town', x: 16, y: 12, facing: 'left' },
          { type: 'fade', kind: 'in', ms: 250 },
        ],
      },
      {
        label: 'SLATEPORT CITY',
        actions: [
          {
            type: 'check_flag',
            flag: 'delivered_steven_letter',
            ifTrue: [
              { type: 'dialogue', lines: ['Aye-aye! Setting course for SLATEPORT CITY!'] },
              { type: 'fade', kind: 'out', ms: 250 },
              { type: 'warp', mapId: 'slateport_city', x: 9, y: 20, facing: 'up' },
              { type: 'fade', kind: 'in', ms: 250 },
            ],
            ifFalse: [
              {
                type: 'dialogue',
                lines: [
                  'Wait a tick! STEVEN is still waiting in GRANITE CAVE near DEWFORD.',
                  'Deliver MR. STONE’s LETTER first, then we’ll sail to SLATEPORT!',
                ],
              },
            ],
          },
        ],
      },
      {
        label: 'SKY PILLAR',
        actions: [
          {
            type: 'check_flag',
            flag: 'dynamo_badge',
            ifTrue: [
              {
                type: 'dialogue',
                lines: [
                  'With the DYNAMO BADGE, you’re ready for the ancient spire!',
                  'Hold onto your hat—we’re sailing to SKY PILLAR SUMMIT!',
                ],
              },
              { type: 'fade', kind: 'out', ms: 300 },
              { type: 'warp', mapId: 'sky_pillar_summit', x: 7, y: 13, facing: 'up' },
              { type: 'fade', kind: 'in', ms: 300 },
            ],
            ifFalse: [
              {
                type: 'dialogue',
                lines: [
                  'The seas around SKY PILLAR are far too fierce right now.',
                  'Prove yourself against WATTSON in MAUVILLE GYM first!',
                ],
              },
            ],
          },
        ],
      },
      {
        label: 'NEVER MIND',
        actions: [{ type: 'dialogue', lines: ['MR. BRINEY: Holler whenever you want to sail!'] }],
      },
    ],
  };
}

/**
 * Complete story, trainer boss, shop, healing, PC, ferry, and bonus scripts.
 */
export const SCRIPTS_BY_ID: Record<string, DialogueScript> = {
  script_pokecenter_nurse: {
    id: 'script_pokecenter_nurse',
    actions: [
      {
        type: 'dialogue',
        speaker: 'NURSE JOY',
        lines: [
          'Welcome to our POKéMON CENTER!',
          'Would you like me to restore your tired POKéMON to full health?',
        ],
      },
      {
        type: 'choice',
        prompt: 'Heal your POKéMON?',
        options: [
          {
            label: 'YES',
            actions: [
              { type: 'dialogue', speaker: 'NURSE JOY', lines: ['Okay, I’ll take your POKéMON for a few seconds.'] },
              { type: 'play_sfx', sfx: 'heal' },
              { type: 'heal_party' },
              { type: 'wait', ms: 400 },
              {
                type: 'dialogue',
                speaker: 'NURSE JOY',
                lines: ['Thank you for waiting! Your POKéMON are fighting fit!'],
              },
            ],
          },
          {
            label: 'NO',
            actions: [{ type: 'dialogue', speaker: 'NURSE JOY', lines: ['We hope to see you again!'] }],
          },
        ],
      },
    ],
  },

  script_pc_terminal: {
    id: 'script_pc_terminal',
    actions: [
      { type: 'play_sfx', sfx: 'confirm' },
      { type: 'dialogue', lines: ['Booted up the POKéMON Storage System!'] },
      { type: 'open_pc' },
    ],
  },

  script_mart_oldale: {
    id: 'script_mart_oldale',
    actions: [
      {
        type: 'check_flag',
        flag: 'oldale_free_potion',
        ifFalse: [
          {
            type: 'dialogue',
            speaker: 'CLERK',
            lines: [
              'Hi! I work at the OLDALE POKé MART.',
              'Here, please take this POTION as a free promotional sample!',
            ],
          },
          { type: 'give_item', itemId: 'potion', quantity: 1 },
          { type: 'play_sfx', sfx: 'item_get' },
          { type: 'set_flag', flag: 'oldale_free_potion', value: true },
        ],
      },
      { type: 'dialogue', speaker: 'CLERK', lines: ['Welcome! How may I serve you?'] },
      { type: 'open_shop', items: ['poke_ball', 'potion', 'antidote', 'paralyz_heal'] },
    ],
  },

  script_mart_petalburg: {
    id: 'script_mart_petalburg',
    actions: [
      { type: 'dialogue', speaker: 'CLERK', lines: ['Welcome to PETALBURG MART!'] },
      {
        type: 'open_shop',
        items: ['poke_ball', 'potion', 'antidote', 'paralyz_heal', 'awakening', 'repel'],
      },
    ],
  },

  script_mart_rustboro: {
    id: 'script_mart_rustboro',
    actions: [
      { type: 'dialogue', speaker: 'CLERK', lines: ['Welcome to RUSTBORO MART!'] },
      {
        type: 'open_shop',
        items: [
          'poke_ball',
          'great_ball',
          'potion',
          'super_potion',
          'antidote',
          'paralyz_heal',
          'escape_rope',
          'repel',
        ],
      },
    ],
  },

  script_mart_slateport: {
    id: 'script_mart_slateport',
    actions: [
      { type: 'dialogue', speaker: 'CLERK', lines: ['Welcome to SLATEPORT MART!'] },
      {
        type: 'open_shop',
        items: [
          'poke_ball',
          'great_ball',
          'potion',
          'super_potion',
          'antidote',
          'paralyz_heal',
          'burn_heal',
          'ice_heal',
          'awakening',
          'repel',
          'escape_rope',
        ],
      },
    ],
  },

  script_mart_mauville: {
    id: 'script_mart_mauville',
    actions: [
      { type: 'dialogue', speaker: 'CLERK', lines: ['Welcome to MAUVILLE MART!'] },
      {
        type: 'open_shop',
        items: [
          'poke_ball',
          'great_ball',
          'ultra_ball',
          'super_potion',
          'hyper_potion',
          'full_heal',
          'revive',
          'antidote',
          'paralyz_heal',
          'super_repel',
          'escape_rope',
        ],
      },
    ],
  },

  script_mart_lavaridge: {
    id: 'script_mart_lavaridge',
    actions: [
      { type: 'dialogue', speaker: 'CLERK', lines: ['Welcome to LAVARIDGE MART!'] },
      {
        type: 'open_shop',
        items: [
          'poke_ball',
          'great_ball',
          'super_potion',
          'hyper_potion',
          'full_heal',
          'revive',
          'burn_heal',
          'antidote',
          'super_repel',
          'escape_rope',
        ],
      },
    ],
  },

  script_mart_fallarbor: {
    id: 'script_mart_fallarbor',
    actions: [
      { type: 'dialogue', speaker: 'CLERK', lines: ['Welcome to FALLARBOR MART!'] },
      {
        type: 'open_shop',
        items: [
          'poke_ball',
          'great_ball',
          'super_potion',
          'hyper_potion',
          'full_heal',
          'revive',
          'antidote',
          'paralyz_heal',
          'escape_rope',
          'super_repel',
        ],
      },
    ],
  },

  script_fallarbor_cozmo: {
    id: 'script_fallarbor_cozmo',
    actions: [
      {
        type: 'check_flag',
        flag: 'mt_chimney_cleared',
        ifTrue: [
          { type: 'set_flag', flag: 'cozmo_met', value: true },
          {
            type: 'dialogue',
            speaker: 'PROF. COZMO',
            lines: [
              'You recovered the METEORITE from TEAM MAGMA atop MT. CHIMNEY?!',
              'Thank you so much! Research in FALLARBOR TOWN is safe thanks to you!',
            ],
          },
        ],
        ifFalse: [
          {
            type: 'check_flag',
            flag: 'cozmo_met',
            ifFalse: [
              {
                type: 'dialogue',
                speaker: 'PROF. COZMO',
                lines: [
                  'Oh, dreadful news! TEAM MAGMA stole the METEORITE I found at METEOR FALLS!',
                  'They headed back toward MT. CHIMNEY to harness its thermal energy.',
                  'If you are heading south toward LAVARIDGE, please be careful!',
                ],
              },
              { type: 'set_flag', flag: 'cozmo_met', value: true },
            ],
            ifTrue: [
              {
                type: 'dialogue',
                speaker: 'PROF. COZMO',
                lines: [
                  'TEAM MAGMA took the METEORITE toward MT. CHIMNEY.',
                  'Please keep an eye out for them on your journey!',
                ],
              },
            ],
          },
        ],
      },
    ],
  },

  script_mom_house: {
    id: 'script_mom_house',
    actions: [
      {
        type: 'check_flag',
        flag: 'got_pokedex',
        ifTrue: [
          {
            type: 'check_flag',
            flag: 'got_running_shoes',
            ifFalse: [
              {
                type: 'dialogue',
                speaker: 'MOM',
                lines: [
                  'Oh! PROF. BIRCH gave you a POKéDEX? How exciting!',
                  'Take these RUNNING SHOES so you can sprint across HOENN!',
                ],
              },
              { type: 'give_item', itemId: 'running_shoes', quantity: 1 },
              { type: 'play_sfx', sfx: 'item_get' },
              { type: 'set_flag', flag: 'got_running_shoes', value: true },
            ],
          },
        ],
      },
      {
        type: 'check_flag',
        flag: 'rescued_birch',
        ifTrue: [
          {
            type: 'dialogue',
            speaker: 'MOM',
            lines: ['Welcome home, sweetheart! Take a quick rest!'],
          },
          { type: 'play_sfx', sfx: 'heal' },
          { type: 'heal_party' },
          {
            type: 'dialogue',
            speaker: 'MOM',
            lines: ['There! Both you and your POKéMON look refreshed!'],
          },
        ],
        ifFalse: [
          {
            type: 'dialogue',
            speaker: 'MOM',
            lines: [
              'Oh, you’re ready for adventure!',
              'PROF. BIRCH lives next door, and I heard he went north up to ROUTE 101.',
            ],
          },
        ],
      },
    ],
  },

  script_birch_rescue: {
    id: 'script_birch_rescue',
    actions: [
      { type: 'emote', target: 'route_101_birch', emote: 'exclamation' },
      { type: 'play_sfx', sfx: 'exclamation' },
      {
        type: 'dialogue',
        speaker: 'PROF. BIRCH',
        lines: [
          'H-help me! A wild ZIGZAGOON is chasing me!',
          'Over there—open my BAG and grab a POKé BALL to rescue me!',
        ],
      },
      { type: 'starter_select' },
      {
        type: 'start_battle',
        config: {
          type: 'wild',
          wildSpeciesId: 'zigzagoon',
          wildLevel: 2,
          canRun: false,
          canCatch: false,
          bgKey: 'tall_grass',
          bgmKey: 'wild_battle',
        },
      },
      { type: 'set_flag', flag: 'rescued_birch', value: true },
      { type: 'heal_party' },
      {
        type: 'dialogue',
        speaker: 'PROF. BIRCH',
        lines: [
          'Whew! That wild ZIGZAGOON nearly had me!',
          'You battled brilliantly! Let’s head back to my LAB in LITTLEROOT TOWN.',
        ],
      },
      { type: 'fade', kind: 'out', ms: 250 },
      { type: 'warp', mapId: 'littleroot_birch_lab', x: 6, y: 6, facing: 'up' },
      { type: 'fade', kind: 'in', ms: 250 },
      {
        type: 'dialogue',
        speaker: 'PROF. BIRCH',
        lines: [
          'Please keep the POKéMON you chose from my BAG as a thank-you!',
          'Head north past OLDALE TOWN to ROUTE 103 to meet my kid, then report back!',
        ],
      },
    ],
  },

  script_birch_lab: {
    id: 'script_birch_lab',
    actions: [
      {
        type: 'check_flag',
        flag: 'rescued_birch',
        ifFalse: [
          {
            type: 'dialogue',
            speaker: 'PROF. BIRCH',
            lines: ['PROF. BIRCH is out doing fieldwork on ROUTE 101 north of town!'],
          },
        ],
        ifTrue: [
          {
            type: 'check_flag',
            flag: 'defeated_rival_1',
            ifFalse: [
              {
                type: 'dialogue',
                speaker: 'PROF. BIRCH',
                lines: [
                  'How’s your new partner doing?',
                  'Go up to ROUTE 103 north of OLDALE TOWN to meet my kid, then come right back!',
                ],
              },
            ],
            ifTrue: [
              {
                type: 'check_flag',
                flag: 'got_pokedex',
                ifFalse: [
                  {
                    type: 'dialogue',
                    speaker: 'PROF. BIRCH',
                    lines: [
                      'So you already battled on ROUTE 103! Amazing progress!',
                      'Here—take this POKéDEX and 5 POKé BALLs to record every species across HOENN!',
                    ],
                  },
                  { type: 'give_item', itemId: 'pokedex', quantity: 1 },
                  { type: 'give_item', itemId: 'poke_ball', quantity: 5 },
                  { type: 'play_sfx', sfx: 'item_get' },
                  { type: 'set_flag', flag: 'got_pokedex', value: true },
                  {
                    type: 'dialogue',
                    speaker: 'PROF. BIRCH',
                    lines: [
                      'Say bye to MOM before setting out west toward PETALBURG CITY!',
                    ],
                  },
                ],
                ifTrue: [
                  {
                    type: 'dialogue',
                    speaker: 'PROF. BIRCH',
                    lines: [
                      'Keep filling that POKéDEX and aim for the HOENN GYM BADGEs!',
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
  },

  script_rival_1: {
    id: 'script_rival_1',
    actions: [
      {
        type: 'check_flag',
        flag: 'defeated_rival_1',
        ifTrue: [
          {
            type: 'dialogue',
            speaker: 'MAY',
            lines: ['Let’s both head back to PROF. BIRCH’s LAB in LITTLEROOT!'],
          },
        ],
        ifFalse: [
          { type: 'emote', target: 'route_103_rival', emote: 'exclamation' },
          { type: 'play_sfx', sfx: 'exclamation' },
          {
            type: 'check_flag',
            flag: 'chose_torchic',
            ifTrue: [{ type: 'start_battle', config: { trainerId: 'rival_1_torchic' } }],
            ifFalse: [
              {
                type: 'check_flag',
                flag: 'chose_mudkip',
                ifTrue: [{ type: 'start_battle', config: { trainerId: 'rival_1_mudkip' } }],
                ifFalse: [{ type: 'start_battle', config: { trainerId: 'rival_1_treecko' } }],
              },
            ],
          },
          { type: 'set_flag', flag: 'defeated_rival_1', value: true },
          {
            type: 'dialogue',
            speaker: 'MAY',
            lines: [
              'You’re a natural trainer!',
              'Let’s go back to PROF. BIRCH’s LAB—he has something special for you.',
            ],
          },
        ],
      },
    ],
  },

  script_norman_gym: {
    id: 'script_norman_gym',
    actions: [
      {
        type: 'check_flag',
        flag: 'wally_tutorial_done',
        ifFalse: [
          {
            type: 'dialogue',
            speaker: 'DAD (NORMAN)',
            lines: [
              'So you’ve finally come to visit my GYM in PETALBURG CITY!',
              'Wait—here comes WALLY. He’s moving away soon and wants to catch a POKéMON.',
            ],
          },
          {
            type: 'dialogue',
            speaker: 'WALLY',
            lines: [
              'Excuse me, MR. NORMAN... Could I borrow a POKéMON to catch my very first partner?',
            ],
          },
          {
            type: 'dialogue',
            speaker: 'DAD (NORMAN)',
            lines: [
              'Of course, WALLY! Take this ZIGZAGOON Lv. 7 and a POKé BALL.',
              'Watch closely so you can see how catching works!',
            ],
          },
          {
            type: 'start_battle',
            config: {
              type: 'tutorial',
              wildSpeciesId: 'ralts',
              wildLevel: 5,
              canRun: false,
              canCatch: true,
              bgKey: 'tall_grass',
              bgmKey: 'wild_battle',
              tutorialScriptId: 'script_norman_gym',
            },
          },
          { type: 'set_flag', flag: 'wally_tutorial_done', value: true },
          {
            type: 'dialogue',
            speaker: 'WALLY',
            lines: ['I caught a RALTS! Thank you so much! I’ll train hard!'],
          },
          {
            type: 'dialogue',
            speaker: 'DAD (NORMAN)',
            lines: [
              'Go west through ROUTE 104 and PETALBURG WOODS to RUSTBORO CITY!',
              'Earn the STONE, KNUCKLE, and DYNAMO BADGEs to prove your strength!',
            ],
          },
        ],
        ifTrue: [
          {
            type: 'check_flag',
            flag: 'balance_badge',
            ifTrue: [
              {
                type: 'dialogue',
                speaker: 'DAD (NORMAN)',
                lines: [
                  'With the BALANCE BADGE, your POKéMON can use SURF across HOENN’s sea routes!',
                  'Visit WALLY’s family outside in PETALBURG—and sail from DEWFORD through ROUTES 105–109!',
                ],
              },
            ],
            ifFalse: [
              {
                type: 'check_flag',
                flag: 'heat_badge',
                ifTrue: [
                  {
                    type: 'dialogue',
                    speaker: 'DAD (NORMAN)',
                    lines: [
                      'You’ve defeated ROXANNE, BRAWLY, WATTSON, and FLANNERY—four BADGEs strong!',
                      'Now it’s time for our promise. Let’s battle with everything we have!',
                    ],
                  },
                  { type: 'start_battle', config: { trainerId: 'leader_norman' } },
                  { type: 'award_badge', badge: 'balance' },
                  { type: 'set_flag', flag: 'balance_badge', value: true },
                  { type: 'play_sfx', sfx: 'badge_get' },
                  {
                    type: 'dialogue',
                    speaker: 'DAD (NORMAN)',
                    lines: [
                      'I can’t hide how proud I am... That BALANCE BADGE belongs to you!',
                      'Now your POKéMON can SURF across water! Please take TM42 FACADE as well.',
                    ],
                  },
                  { type: 'give_item', itemId: 'tm42_facade', quantity: 1 },
                  { type: 'play_sfx', sfx: 'item_get' },
                ],
                ifFalse: [
                  {
                    type: 'check_flag',
                    flag: 'dynamo_badge',
                    ifTrue: [
                      {
                        type: 'dialogue',
                        speaker: 'DAD (NORMAN)',
                        lines: [
                          'Three BADGEs already—including WATTSON’s DYNAMO BADGE!',
                          'Defeat FLANNERY in LAVARIDGE TOWN for the HEAT BADGE, then come face me!',
                        ],
                      },
                    ],
                    ifFalse: [
                      {
                        type: 'dialogue',
                        speaker: 'DAD (NORMAN)',
                        lines: [
                          'Keep challenging the GYM LEADERs in RUSTBORO, DEWFORD, MAUVILLE, and LAVARIDGE!',
                        ],
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
  },

  script_scott_petalburg: {
    id: 'script_scott_petalburg',
    actions: [
      {
        type: 'dialogue',
        speaker: 'SCOTT',
        lines: [
          'Hey there! Name’s SCOTT. I travel HOENN scouting talented TRAINERs.',
          'Something tells me I’ll be hearing your name a lot!',
        ],
      },
      { type: 'set_flag', flag: 'scott_petalburg_done', value: true },
    ],
  },

  script_petalburg_woods_aqua: {
    id: 'script_petalburg_woods_aqua',
    actions: [
      {
        type: 'check_flag',
        flag: 'woods_aqua_defeated',
        ifTrue: [
          {
            type: 'dialogue',
            speaker: 'DEVON RESEARCHER',
            lines: ['Thank you again for driving off that TEAM AQUA GRUNT!'],
          },
        ],
        ifFalse: [
          { type: 'emote', target: 'woods_aqua_grunt', emote: 'exclamation' },
          { type: 'play_sfx', sfx: 'exclamation' },
          {
            type: 'dialogue',
            speaker: 'DEVON RESEARCHER',
            lines: ['Eek! This TEAM AQUA member is trying to steal my DEVON documents!'],
          },
          { type: 'start_battle', config: { trainerId: 'aqua_grunt_woods' } },
          { type: 'set_flag', flag: 'woods_aqua_defeated', value: true },
          {
            type: 'dialogue',
            speaker: 'DEVON RESEARCHER',
            lines: [
              'Phew, that was close! Please take this GREAT BALL as my thanks!',
            ],
          },
          { type: 'give_item', itemId: 'great_ball', quantity: 1 },
          { type: 'play_sfx', sfx: 'item_get' },
        ],
      },
    ],
  },

  script_woods_miracle_seed: {
    id: 'script_woods_miracle_seed',
    actions: [
      {
        type: 'check_flag',
        flag: 'woods_miracle_seed',
        ifFalse: [
          {
            type: 'dialogue',
            lines: ['The forest air is refreshing! Give this MIRACLE SEED to a GRASS POKéMON!'],
          },
          { type: 'give_item', itemId: 'miracle_seed', quantity: 1 },
          { type: 'play_sfx', sfx: 'item_get' },
          { type: 'set_flag', flag: 'woods_miracle_seed', value: true },
        ],
        ifTrue: [
          { type: 'dialogue', lines: ['MIRACLE SEED boosts the power of GRASS-type moves!'] },
        ],
      },
    ],
  },

  script_flower_shop_pail: {
    id: 'script_flower_shop_pail',
    actions: [
      {
        type: 'check_flag',
        flag: 'flower_shop_pail',
        ifFalse: [
          {
            type: 'dialogue',
            speaker: 'FLORIST',
            lines: [
              'Welcome to the PRETTY PETAL FLOWER SHOP!',
              'Please take this WAILMER PAIL to water BERRIES you find across HOENN!',
            ],
          },
          { type: 'give_item', itemId: 'wailmer_pail', quantity: 1 },
          { type: 'play_sfx', sfx: 'item_get' },
          { type: 'set_flag', flag: 'flower_shop_pail', value: true },
        ],
        ifTrue: [
          {
            type: 'dialogue',
            speaker: 'FLORIST',
            lines: ['Healthy BERRIES grow strong when watered with the WAILMER PAIL!'],
          },
        ],
      },
    ],
  },

  script_r104_bullet_seed: {
    id: 'script_r104_bullet_seed',
    actions: [
      {
        type: 'check_flag',
        flag: 'r104_bullet_seed',
        ifFalse: [
          {
            type: 'dialogue',
            lines: ['Rapid-fire seeds are awesome! Here, take TM09 BULLET SEED!'],
          },
          { type: 'give_item', itemId: 'tm09_bullet_seed', quantity: 1 },
          { type: 'play_sfx', sfx: 'item_get' },
          { type: 'set_flag', flag: 'r104_bullet_seed', value: true },
        ],
        ifTrue: [
          { type: 'dialogue', lines: ['BULLET SEED strikes 2 to 5 times in one turn!'] },
        ],
      },
    ],
  },

  script_briney_cottage: {
    id: 'script_briney_cottage',
    actions: [
      {
        type: 'check_flag',
        flag: 'rescued_peeko',
        ifFalse: [
          {
            type: 'dialogue',
            speaker: 'MR. BRINEY',
            lines: [
              'Oh, woe is me! A TEAM AQUA scoundrel stole my darling PEEKO!',
              'He ran east past RUSTBORO CITY toward RUSTURF TUNNEL!',
            ],
          },
        ],
        ifTrue: [
          {
            type: 'dialogue',
            speaker: 'MR. BRINEY',
            lines: ['Aha! My hero! Whenever you’re ready to set sail, just say the word!'],
          },
          makeBrineySailChoices(),
        ],
      },
    ],
  },

  script_briney_route104: {
    id: 'script_briney_route104',
    actions: [makeBrineySailChoices()],
  },

  script_rustboro_school_claw: {
    id: 'script_rustboro_school_claw',
    actions: [
      {
        type: 'check_flag',
        flag: 'rustboro_quick_claw',
        ifFalse: [
          {
            type: 'dialogue',
            speaker: 'TEACHER',
            lines: [
              'Welcome to the POKéMON TRAINERS’ SCHOOL!',
              'Take this QUICK CLAW—held items can occasionally let slower POKéMON move first!',
            ],
          },
          { type: 'give_item', itemId: 'quick_claw', quantity: 1 },
          { type: 'play_sfx', sfx: 'item_get' },
          { type: 'set_flag', flag: 'rustboro_quick_claw', value: true },
        ],
        ifTrue: [
          {
            type: 'dialogue',
            speaker: 'TEACHER',
            lines: ['Remember: STEEL resists GHOST and DARK moves in HOENN!'],
          },
        ],
      },
    ],
  },

  script_cutter_hm01: {
    id: 'script_cutter_hm01',
    actions: [
      {
        type: 'check_flag',
        flag: 'rustboro_hm01_cut',
        ifFalse: [
          {
            type: 'dialogue',
            speaker: 'CUTTER',
            lines: [
              'They call me the CUTTER! Take this HM01 CUT!',
              'Once you earn the STONE BADGE, you can slice down small obstructing trees!',
            ],
          },
          { type: 'give_item', itemId: 'hm01_cut', quantity: 1 },
          { type: 'play_sfx', sfx: 'item_get' },
          { type: 'set_flag', flag: 'rustboro_hm01_cut', value: true },
        ],
        ifTrue: [
          { type: 'dialogue', speaker: 'CUTTER', lines: ['Slash away with HM01 CUT!'] },
        ],
      },
    ],
  },

  script_roxanne_gym: {
    id: 'script_roxanne_gym',
    actions: [
      {
        type: 'check_flag',
        flag: 'stone_badge',
        ifFalse: [
          { type: 'start_battle', config: { trainerId: 'leader_roxanne' } },
          { type: 'award_badge', badge: 'stone' },
          { type: 'set_flag', flag: 'stone_badge', value: true },
          { type: 'play_sfx', sfx: 'badge_get' },
          {
            type: 'dialogue',
            speaker: 'ROXANNE',
            lines: [
              'You defeated me! I present to you the official STONE BADGE!',
              'Please also accept TM39 ROCK TOMB as a keepsake!',
            ],
          },
          { type: 'give_item', itemId: 'tm39_rock_tomb', quantity: 1 },
          { type: 'play_sfx', sfx: 'item_get' },
        ],
        ifTrue: [
          {
            type: 'dialogue',
            speaker: 'ROXANNE',
            lines: ['With the STONE BADGE, continue your journey east onto ROUTE 116!'],
          },
        ],
      },
    ],
  },

  script_devon_robbed_aide: {
    id: 'script_devon_robbed_aide',
    actions: [
      {
        type: 'dialogue',
        speaker: 'DEVON RESEARCHER',
        lines: [
          'Help! A TEAM AQUA GRUNT just stole our DEVON GOODS!',
          'He sprinted east onto ROUTE 116 toward RUSTURF TUNNEL!',
        ],
      },
    ],
  },

  script_rusturf_aqua: {
    id: 'script_rusturf_aqua',
    actions: [
      {
        type: 'check_flag',
        flag: 'recovered_devon_goods',
        ifFalse: [
          { type: 'emote', target: 'rusturf_aqua_grunt', emote: 'exclamation' },
          { type: 'play_sfx', sfx: 'exclamation' },
          { type: 'start_battle', config: { trainerId: 'aqua_grunt_tunnel' } },
          { type: 'set_flag', flag: 'recovered_devon_goods', value: true },
          { type: 'set_flag', flag: 'rescued_peeko', value: true },
          {
            type: 'dialogue',
            speaker: 'DEVON GOODS',
            lines: ['Recovered the DEVON GOODS!'],
          },
          { type: 'give_item', itemId: 'devon_goods', quantity: 1 },
          { type: 'play_sfx', sfx: 'item_get' },
          {
            type: 'dialogue',
            speaker: 'MR. BRINEY',
            lines: [
              'PEEEKO! You saved my sweet PEEKO and the DEVON GOODS!',
              'Take this REPEAT BALL, and visit me on ROUTE 104 whenever you want to sail to DEWFORD!',
            ],
          },
          { type: 'give_item', itemId: 'repeat_ball', quantity: 1 },
          { type: 'play_sfx', sfx: 'item_get' },
        ],
        ifTrue: [
          {
            type: 'dialogue',
            lines: ['The tunnel echoes softly with the cries of wild WHISMUR.'],
          },
        ],
      },
    ],
  },

  script_rusturf_strength: {
    id: 'script_rusturf_strength',
    actions: [
      {
        type: 'check_flag',
        flag: 'got_hm04_strength',
        ifTrue: [
          {
            type: 'dialogue',
            speaker: 'BLACK BELT',
            lines: [
              'With the HEAT BADGE and HM04 STRENGTH, your POKéMON can shove heavy boulders out of the way!',
            ],
          },
        ],
        ifFalse: [
          {
            type: 'dialogue',
            speaker: 'BLACK BELT',
            lines: [
              'You cleared a path through RUSTURF TUNNEL! Take this HM04 STRENGTH as thanks!',
            ],
          },
          { type: 'give_item', itemId: 'hm04_strength', quantity: 1 },
          { type: 'play_sfx', sfx: 'item_get' },
          { type: 'set_flag', flag: 'got_hm04_strength', value: true },
        ],
      },
    ],
  },

  script_mr_stone: {
    id: 'script_mr_stone',
    actions: [
      {
        type: 'check_flag',
        flag: 'delivered_steven_letter',
        ifTrue: [
          {
            type: 'check_flag',
            flag: 'got_exp_share',
            ifFalse: [
              {
                type: 'dialogue',
                speaker: 'MR. STONE',
                lines: [
                  'You delivered my LETTER to STEVEN in GRANITE CAVE?! Splendid!',
                  'Take DEVON’s pride and joy—the EXP. SHARE!',
                ],
              },
              { type: 'give_item', itemId: 'exp_share', quantity: 1 },
              { type: 'play_sfx', sfx: 'item_get' },
              { type: 'set_flag', flag: 'got_exp_share', value: true },
            ],
            ifTrue: [
              {
                type: 'dialogue',
                speaker: 'MR. STONE',
                lines: ['May DEVON’s inventions aid you all the way to the POKéMON LEAGUE!'],
              },
            ],
          },
        ],
        ifFalse: [
          {
            type: 'check_flag',
            flag: 'got_steven_letter',
            ifTrue: [
              {
                type: 'dialogue',
                speaker: 'MR. STONE',
                lines: ['Please deliver that LETTER to STEVEN inside GRANITE CAVE in DEWFORD!'],
              },
            ],
            ifFalse: [
              {
                type: 'check_flag',
                flag: 'recovered_devon_goods',
                ifTrue: [
                  {
                    type: 'dialogue',
                    speaker: 'MR. STONE',
                    lines: [
                      'Ah! You recovered our DEVON GOODS from RUSTURF TUNNEL!',
                      'Take this GREAT BALL, a POKéNAV, and a LETTER for STEVEN in DEWFORD!',
                    ],
                  },
                  { type: 'remove_item', itemId: 'devon_goods', quantity: 1 },
                  { type: 'give_item', itemId: 'great_ball', quantity: 1 },
                  { type: 'give_item', itemId: 'pokenav', quantity: 1 },
                  { type: 'give_item', itemId: 'letter', quantity: 1 },
                  { type: 'play_sfx', sfx: 'item_get' },
                  { type: 'set_flag', flag: 'got_steven_letter', value: true },
                ],
                ifFalse: [
                  {
                    type: 'dialogue',
                    speaker: 'MR. STONE',
                    lines: [
                      'I am MR. STONE, President of DEVON CORP.',
                      'We are counting on you once you earn the STONE BADGE!',
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
  },

  script_dewford_fisherman: {
    id: 'script_dewford_fisherman',
    actions: [
      {
        type: 'check_flag',
        flag: 'dewford_old_rod',
        ifFalse: [
          {
            type: 'dialogue',
            speaker: 'FISHERMAN',
            lines: [
              'Hey, youngster! Want to fish the bright blue waters of DEWFORD?',
              'Take this OLD ROD and reel in MAGIKARP and TENTACOOL!',
            ],
          },
          { type: 'give_item', itemId: 'old_rod', quantity: 1 },
          { type: 'play_sfx', sfx: 'item_get' },
          { type: 'set_flag', flag: 'dewford_old_rod', value: true },
        ],
        ifTrue: [
          {
            type: 'dialogue',
            speaker: 'FISHERMAN',
            lines: ['Good luck hooking a big catch with that OLD ROD!'],
          },
        ],
      },
    ],
  },

  script_dewford_silk_scarf: {
    id: 'script_dewford_silk_scarf',
    actions: [
      {
        type: 'check_flag',
        flag: 'dewford_silk_scarf',
        ifFalse: [
          {
            type: 'dialogue',
            lines: ['This SILK SCARF is the trendiest item in DEWFORD HALL! It’s yours!'],
          },
          { type: 'give_item', itemId: 'silk_scarf', quantity: 1 },
          { type: 'play_sfx', sfx: 'item_get' },
          { type: 'set_flag', flag: 'dewford_silk_scarf', value: true },
        ],
        ifTrue: [
          { type: 'dialogue', lines: ['SILK SCARF powers up NORMAL-type attacks!'] },
        ],
      },
    ],
  },

  script_brawly_gym: {
    id: 'script_brawly_gym',
    actions: [
      {
        type: 'check_flag',
        flag: 'knuckle_badge',
        ifFalse: [
          { type: 'start_battle', config: { trainerId: 'leader_brawly' } },
          { type: 'award_badge', badge: 'knuckle' },
          { type: 'set_flag', flag: 'knuckle_badge', value: true },
          { type: 'play_sfx', sfx: 'badge_get' },
          {
            type: 'dialogue',
            speaker: 'BRAWLY',
            lines: [
              'What a wave! The KNUCKLE BADGE and TM08 BULK UP belong to you!',
            ],
          },
          { type: 'give_item', itemId: 'tm08_bulk_up', quantity: 1 },
          { type: 'play_sfx', sfx: 'item_get' },
        ],
        ifTrue: [
          {
            type: 'dialogue',
            speaker: 'BRAWLY',
            lines: ['Head into GRANITE CAVE north of town—STEVEN was looking inside!'],
          },
        ],
      },
    ],
  },

  script_granite_flash: {
    id: 'script_granite_flash',
    actions: [
      {
        type: 'check_flag',
        flag: 'granite_hm05_flash',
        ifFalse: [
          {
            type: 'dialogue',
            speaker: 'HIKER',
            lines: [
              'It gets dark down in GRANITE CAVE! Take HM05 FLASH to light your way!',
            ],
          },
          { type: 'give_item', itemId: 'hm05_flash', quantity: 1 },
          { type: 'play_sfx', sfx: 'item_get' },
          { type: 'set_flag', flag: 'granite_hm05_flash', value: true },
        ],
        ifTrue: [
          {
            type: 'dialogue',
            speaker: 'HIKER',
            lines: ['Rumor has it ARON and SABLEYE lurk in the lower floor B1F!'],
          },
        ],
      },
    ],
  },

  script_steven_granite: {
    id: 'script_steven_granite',
    actions: [
      {
        type: 'check_flag',
        flag: 'delivered_steven_letter',
        ifTrue: [
          {
            type: 'dialogue',
            speaker: 'STEVEN',
            lines: [
              'Thank you again for delivering my father’s LETTER.',
              'MR. BRINEY can take you to SLATEPORT CITY now! Don’t forget to revisit MR. STONE too.',
            ],
          },
        ],
        ifFalse: [
          {
            type: 'check_flag',
            flag: 'got_steven_letter',
            ifTrue: [
              {
                type: 'dialogue',
                speaker: 'STEVEN',
                lines: [
                  'My name is STEVEN. Are you looking for me? Oh—a LETTER from DEVON!',
                  'Please accept TM47 STEEL WING in gratitude!',
                ],
              },
              { type: 'remove_item', itemId: 'letter', quantity: 1 },
              { type: 'give_item', itemId: 'tm47_steel_wing', quantity: 1 },
              { type: 'play_sfx', sfx: 'item_get' },
              { type: 'set_flag', flag: 'delivered_steven_letter', value: true },
              {
                type: 'dialogue',
                speaker: 'STEVEN',
                lines: [
                  'MR. BRINEY can sail you on to SLATEPORT CITY now, and my father has a gift at DEVON CORP!',
                ],
              },
            ],
            ifFalse: [
              {
                type: 'dialogue',
                speaker: 'STEVEN',
                lines: [
                  'I’m STEVEN, collecting rare stones in GRANITE CAVE.',
                  'If you visit DEVON CORP in RUSTBORO CITY, tell MR. STONE I say hello!',
                ],
              },
            ],
          },
        ],
      },
    ],
  },

  script_briney_dewford: {
    id: 'script_briney_dewford',
    actions: [makeBrineySailChoices()],
  },

  script_briney_slateport: {
    id: 'script_briney_slateport',
    actions: [makeBrineySailChoices()],
  },

  script_museum_thief_grunt: {
    id: 'script_museum_thief_grunt',
    actions: [
      {
        type: 'check_flag',
        flag: 'museum_thief_received',
        ifFalse: [
          {
            type: 'dialogue',
            speaker: 'AQUA GRUNT',
            lines: [
              'Ack! You’re the kid from PETALBURG WOODS and RUSTURF TUNNEL?!',
              'T-take TM46 THIEF and pretend you never saw me!',
            ],
          },
          { type: 'give_item', itemId: 'tm46_thief', quantity: 1 },
          { type: 'play_sfx', sfx: 'item_get' },
          { type: 'set_flag', flag: 'museum_thief_received', value: true },
        ],
      },
    ],
  },

  script_museum_aqua_1: {
    id: 'script_museum_aqua_1',
    actions: [
      {
        type: 'check_flag',
        flag: 'museum_grunt1_done',
        ifFalse: [
          { type: 'start_battle', config: { trainerId: 'aqua_grunt_museum_1' } },
          { type: 'set_flag', flag: 'museum_grunt1_done', value: true },
        ],
        ifTrue: [
          { type: 'dialogue', speaker: 'AQUA GRUNT', lines: ['Outta my way!'] },
        ],
      },
    ],
  },

  script_museum_aqua_2: {
    id: 'script_museum_aqua_2',
    actions: [
      {
        type: 'check_flag',
        flag: 'museum_grunt2_done',
        ifFalse: [
          { type: 'start_battle', config: { trainerId: 'aqua_grunt_museum_2' } },
          { type: 'set_flag', flag: 'museum_grunt2_done', value: true },
        ],
        ifTrue: [
          { type: 'dialogue', speaker: 'AQUA GRUNT', lines: ['Boss ARCHIE is on the move...'] },
        ],
      },
    ],
  },

  script_capt_stern_museum: {
    id: 'script_capt_stern_museum',
    actions: [
      {
        type: 'check_flag',
        flag: 'museum_aqua_done',
        ifTrue: [
          {
            type: 'dialogue',
            speaker: 'CAPT. STERN',
            lines: ['Thanks again! Head north onto ROUTE 110 toward MAUVILLE CITY!'],
          },
        ],
        ifFalse: [
          {
            type: 'check_flag',
            flag: 'museum_grunt1_done',
            ifTrue: [
              {
                type: 'check_flag',
                flag: 'museum_grunt2_done',
                ifTrue: [
                  {
                    type: 'dialogue',
                    speaker: 'ARCHIE',
                    lines: [
                      'So you’re the meddling trainer ruining TEAM AQUA’s plans.',
                      'We seek to expand the seas for POKéMON! Remember my name: ARCHIE!',
                    ],
                  },
                  { type: 'set_flag', flag: 'museum_aqua_done', value: true },
                  {
                    type: 'dialogue',
                    speaker: 'CAPT. STERN',
                    lines: [
                      'That was TEAM AQUA’s leader, ARCHIE! Thanks for keeping the DEVON PARTS safe!',
                      'The road north through ROUTE 110 to MAUVILLE CITY is now clear!',
                    ],
                  },
                ],
                ifFalse: [
                  {
                    type: 'dialogue',
                    speaker: 'CAPT. STERN',
                    lines: ['Watch out! There is still a TEAM AQUA GRUNT guarding the exhibit!'],
                  },
                ],
              },
            ],
            ifFalse: [
              {
                type: 'dialogue',
                speaker: 'CAPT. STERN',
                lines: ['Please help clear the TEAM AQUA GRUNTs blocking the museum hall!'],
              },
            ],
          },
        ],
      },
    ],
  },

  script_slateport_battle_tent: {
    id: 'script_slateport_battle_tent',
    actions: [
      {
        type: 'dialogue',
        speaker: 'BATTLE TENT HOST',
        lines: [
          'Welcome to the SLATEPORT BATTLE TENT showcase!',
          'Challenge our Lv. 30 Factory Ace to earn a FULL HEAL!',
        ],
      },
      {
        type: 'choice',
        prompt: 'Take the Lv. 30 Battle Tent exhibition challenge?',
        options: [
          {
            label: 'CHALLENGE',
            actions: [
              { type: 'start_battle', config: { trainerId: 'slateport_battle_tent_ace' } },
              {
                type: 'check_flag',
                flag: 'battle_tent_reward',
                ifFalse: [
                  { type: 'give_item', itemId: 'full_heal', quantity: 1 },
                  { type: 'play_sfx', sfx: 'item_get' },
                  { type: 'set_flag', flag: 'battle_tent_reward', value: true },
                ],
              },
            ],
          },
          {
            label: 'NOT NOW',
            actions: [{ type: 'dialogue', lines: ['Come back whenever your party is ready!'] }],
          },
        ],
      },
    ],
  },

  script_rival_2: {
    id: 'script_rival_2',
    actions: [
      {
        type: 'check_flag',
        flag: 'defeated_rival_2',
        ifTrue: [
          {
            type: 'dialogue',
            speaker: 'MAY',
            lines: ['Good luck against WATTSON in MAUVILLE GYM!'],
          },
        ],
        ifFalse: [
          { type: 'emote', target: 'route_110_rival', emote: 'exclamation' },
          { type: 'play_sfx', sfx: 'exclamation' },
          {
            type: 'check_flag',
            flag: 'chose_torchic',
            ifTrue: [{ type: 'start_battle', config: { trainerId: 'rival_2_torchic' } }],
            ifFalse: [
              {
                type: 'check_flag',
                flag: 'chose_mudkip',
                ifTrue: [{ type: 'start_battle', config: { trainerId: 'rival_2_mudkip' } }],
                ifFalse: [{ type: 'start_battle', config: { trainerId: 'rival_2_treecko' } }],
              },
            ],
          },
          { type: 'set_flag', flag: 'defeated_rival_2', value: true },
          {
            type: 'dialogue',
            speaker: 'MAY',
            lines: ['Take this ITEMFINDER! See you in MAUVILLE CITY!'],
          },
          { type: 'give_item', itemId: 'itemfinder', quantity: 1 },
          { type: 'play_sfx', sfx: 'item_get' },
        ],
      },
    ],
  },

  script_mauville_rock_smash: {
    id: 'script_mauville_rock_smash',
    actions: [
      {
        type: 'check_flag',
        flag: 'mauville_rock_smash',
        ifFalse: [
          {
            type: 'dialogue',
            speaker: 'ROCK SMASH GUY',
            lines: [
              'Crush cracked boulders with HM06 ROCK SMASH!',
              'Here, take a copy—once you beat WATTSON, you can smash rocks outside battle!',
            ],
          },
          { type: 'give_item', itemId: 'hm06_rock_smash', quantity: 1 },
          { type: 'play_sfx', sfx: 'item_get' },
          { type: 'set_flag', flag: 'mauville_rock_smash', value: true },
        ],
        ifTrue: [
          {
            type: 'dialogue',
            speaker: 'ROCK SMASH GUY',
            lines: ['With the DYNAMO BADGE, cracked boulders are no match for ROCK SMASH!'],
          },
        ],
      },
    ],
  },

  script_rydel_bike: {
    id: 'script_rydel_bike',
    actions: [
      {
        type: 'check_flag',
        flag: 'mauville_mach_bike',
        ifFalse: [
          {
            type: 'dialogue',
            speaker: 'RYDEL',
            lines: [
              'Welcome to RYDEL’S CYCLES! Those RUNNING SHOES look worn out!',
              'Let me sponsor you with our blazing fast MACH BIKE!',
            ],
          },
          { type: 'give_item', itemId: 'mach_bike', quantity: 1 },
          { type: 'play_sfx', sfx: 'item_get' },
          { type: 'set_flag', flag: 'mauville_mach_bike', value: true },
        ],
        ifTrue: [
          {
            type: 'dialogue',
            speaker: 'RYDEL',
            lines: ['Zoom through HOENN’s sandy slopes with the MACH BIKE!'],
          },
        ],
      },
    ],
  },

  script_wally_mauville: {
    id: 'script_wally_mauville',
    actions: [
      {
        type: 'check_flag',
        flag: 'defeated_wally_mauville',
        ifFalse: [
          { type: 'emote', target: 'mauville_wally', emote: 'exclamation' },
          { type: 'play_sfx', sfx: 'exclamation' },
          { type: 'start_battle', config: { trainerId: 'wally_mauville' } },
          { type: 'set_flag', flag: 'defeated_wally_mauville', value: true },
        ],
        ifTrue: [
          {
            type: 'dialogue',
            speaker: 'WALLY',
            lines: ['Good luck inside MAUVILLE GYM!'],
          },
        ],
      },
    ],
  },

  script_wattson_gym: {
    id: 'script_wattson_gym',
    actions: [
      {
        type: 'check_flag',
        flag: 'dynamo_badge',
        ifFalse: [
          { type: 'start_battle', config: { trainerId: 'leader_wattson' } },
          { type: 'award_badge', badge: 'dynamo' },
          { type: 'set_flag', flag: 'dynamo_badge', value: true },
          { type: 'play_sfx', sfx: 'badge_get' },
          {
            type: 'dialogue',
            speaker: 'WATTSON',
            lines: [
              'Wahahaha! You’ve earned the DYNAMO BADGE and TM34 SHOCK WAVE!',
              'Seek out MR. BRINEY at the SLATEPORT or DEWFORD harbor—the legendary SKY PILLAR awaits!',
            ],
          },
          { type: 'give_item', itemId: 'tm34_shock_wave', quantity: 1 },
          { type: 'play_sfx', sfx: 'item_get' },
        ],
        ifTrue: [
          {
            type: 'dialogue',
            speaker: 'WATTSON',
            lines: [
              'Wahahaha! Sail with MR. BRINEY from SLATEPORT or DEWFORD to challenge SKY PILLAR SUMMIT!',
            ],
          },
        ],
      },
    ],
  },

  script_lavaridge_guide: {
    id: 'script_lavaridge_guide',
    actions: [
      {
        type: 'dialogue',
        speaker: 'HOT SPRINGS GUIDE',
        lines: [
          'Welcome to LAVARIDGE TOWN!',
          'The hot springs bubble up from the volcano and heal tired POKéMON.',
          'FLANNERY, our GYM LEADER, trains FIRE POKéMON right next door!',
        ],
      },
    ],
  },

  script_lavaridge_hot_spring: {
    id: 'script_lavaridge_hot_spring',
    actions: [
      {
        type: 'dialogue',
        speaker: 'HOT SPRING ELDER',
        lines: [
          'Hohoho! Nothing beats a soak in the steaming LAVARIDGE hot springs.',
          'Let your POKéMON rest in the warm mineral water!',
        ],
      },
      { type: 'play_sfx', sfx: 'heal' },
      { type: 'heal_party' },
      {
        type: 'dialogue',
        speaker: 'HOT SPRING ELDER',
        lines: ['There you go! Your POKéMON look refreshed and full of energy!'],
      },
    ],
  },

  script_lavaridge_herb_shop: {
    id: 'script_lavaridge_herb_shop',
    actions: [
      {
        type: 'dialogue',
        speaker: 'HERBALIST',
        lines: [
          'Welcome to the LAVARIDGE HERB SHOP!',
          'Our bitter herbal remedies work wonders in tough battles!',
        ],
      },
      {
        type: 'open_shop',
        items: ['energy_powder', 'energy_root', 'heal_powder', 'revival_herb'],
      },
    ],
  },

  script_lavaridge_wynaut_egg: {
    id: 'script_lavaridge_wynaut_egg',
    actions: [
      {
        type: 'check_flag',
        flag: 'got_wynaut_egg',
        ifFalse: [
          {
            type: 'dialogue',
            speaker: 'OLD WOMAN',
            lines: [
              'I found this curious POKéMON EGG warming near the hot springs.',
              'Would you like to look after it and walk with it until it hatches?',
            ],
          },
          {
            type: 'choice',
            prompt: 'Accept the POKéMON EGG?',
            options: [
              {
                label: 'YES',
                actions: [
                  { type: 'give_pokemon', speciesId: 'wynaut', level: 5, isEgg: true, eggSteps: 200 },
                  { type: 'set_flag', flag: 'got_wynaut_egg', value: true },
                  {
                    type: 'dialogue',
                    speaker: 'OLD WOMAN',
                    lines: ['Keep it in your party and walk around. Take good care of it!'],
                  },
                ],
              },
              {
                label: 'NO',
                actions: [
                  {
                    type: 'dialogue',
                    speaker: 'OLD WOMAN',
                    lines: ['Come back anytime if you change your mind.'],
                  },
                ],
              },
            ],
          },
        ],
        ifTrue: [
          {
            type: 'dialogue',
            speaker: 'OLD WOMAN',
            lines: ['How is that little EGG doing? Walking keeps it warm and ready to hatch!'],
          },
        ],
      },
    ],
  },

  script_flannery_gym: {
    id: 'script_flannery_gym',
    actions: [
      {
        type: 'check_flag',
        flag: 'heat_badge',
        ifFalse: [
          { type: 'start_battle', config: { trainerId: 'leader_flannery' } },
          { type: 'award_badge', badge: 'heat' },
          { type: 'set_flag', flag: 'heat_badge', value: true },
          { type: 'play_sfx', sfx: 'badge_get' },
          {
            type: 'dialogue',
            speaker: 'FLANNERY',
            lines: [
              'You’ve earned the HEAT BADGE! Your POKéMON can now use STRENGTH outside of battle.',
              'Please take TM50 OVERHEAT as well!',
            ],
          },
          { type: 'give_item', itemId: 'tm50_overheat', quantity: 1 },
          { type: 'play_sfx', sfx: 'item_get' },
        ],
        ifTrue: [
          {
            type: 'dialogue',
            speaker: 'FLANNERY',
            lines: ['The HEAT BADGE proves your POKéMON can withstand any blaze!'],
          },
        ],
      },
    ],
  },

  script_rayquaza_encounter: {
    id: 'script_rayquaza_encounter',
    actions: [
      {
        type: 'check_flag',
        flag: 'sootopolis_crisis_awakened',
        ifTrue: [
          {
            type: 'check_flag',
            flag: 'sootopolis_crisis_resolved',
            ifFalse: [
              { type: 'play_sfx', sfx: 'cry' },
              {
                type: 'dialogue',
                speaker: 'RAYQUAZA',
                lines: [
                  'Gyaaaaooooh!! RAYQUAZA awakens and soars down toward SOOTOPOLIS CITY to quell GROUDON and KYOGRE!',
                ],
              },
              { type: 'set_flag', flag: 'sootopolis_crisis_resolved', value: true },
              { type: 'warp', mapId: 'sootopolis_city', x: 10, y: 9, facing: 'up' },
            ],
            ifTrue: [
              {
                type: 'check_flag',
                flag: 'rayquaza_encountered',
                ifFalse: [
                  { type: 'play_sfx', sfx: 'cry' },
                  {
                    type: 'dialogue',
                    speaker: 'RAYQUAZA',
                    lines: ['Gyaaaaooooh!! The Sky High POKéMON descends from the ozone layer!'],
                  },
                  {
                    type: 'start_battle',
                    config: {
                      type: 'wild',
                      wildSpeciesId: 'rayquaza',
                      wildLevel: 70,
                      canRun: true,
                      canCatch: true,
                      bgKey: 'cave',
                      bgmKey: 'legendary_battle',
                    },
                  },
                  { type: 'set_flag', flag: 'rayquaza_encountered', value: true },
                ],
                ifTrue: [
                  {
                    type: 'dialogue',
                    lines: ['The summit winds blow calmly across SKY PILLAR.'],
                  },
                ],
              },
            ],
          },
        ],
        ifFalse: [
          {
            type: 'check_flag',
            flag: 'rayquaza_encountered',
            ifFalse: [
              { type: 'play_sfx', sfx: 'cry' },
              {
                type: 'dialogue',
                speaker: 'RAYQUAZA',
                lines: ['Gyaaaaooooh!! The Sky High POKéMON descends from the ozone layer!'],
              },
              {
                type: 'start_battle',
                config: {
                  type: 'wild',
                  wildSpeciesId: 'rayquaza',
                  wildLevel: 70,
                  canRun: true,
                  canCatch: true,
                  bgKey: 'cave',
                  bgmKey: 'legendary_battle',
                },
              },
              { type: 'set_flag', flag: 'rayquaza_encountered', value: true },
            ],
            ifTrue: [
              {
                type: 'dialogue',
                lines: ['The summit winds blow calmly across SKY PILLAR.'],
              },
            ],
          },
        ],
      },
    ],
  },

  script_mt_chimney_magma: {
    id: 'script_mt_chimney_magma',
    actions: [
      {
        type: 'check_flag',
        flag: 'mt_chimney_cleared',
        ifFalse: [
          { type: 'emote', target: 'chimney_magma_tabitha', emote: 'exclamation' },
          { type: 'play_sfx', sfx: 'exclamation' },
          {
            type: 'dialogue',
            speaker: 'TABITHA',
            lines: [
              'Halt! You’re the meddling kid from FALLARBOR TOWN!',
              'With PROF. COZMO’s METEORITE powering our machine, MT. CHIMNEY will erupt with land-expanding energy!',
            ],
          },
          { type: 'start_battle', config: { trainerId: 'magma_admin_tabitha' } },
          { type: 'set_flag', flag: 'mt_chimney_cleared', value: true },
          {
            type: 'dialogue',
            speaker: 'TABITHA',
            lines: [
              'Gah! You stopped TEAM MAGMA’s machine right at the crater’s edge!',
              'Fine—take PROF. COZMO’s METEORITE back! We’ll retreat for now, but TEAM MAGMA isn’t finished!',
            ],
          },
        ],
        ifTrue: [
          {
            type: 'dialogue',
            speaker: 'TABITHA',
            lines: [
              'The crater is quiet again... JAGGED PASS to the south leads down to LAVARIDGE TOWN.',
            ],
          },
        ],
      },
    ],
  },

  script_sky_pillar_return: {
    id: 'script_sky_pillar_return',
    actions: [
      {
        type: 'choice',
        prompt: 'Sail back to SLATEPORT CITY?',
        options: [
          {
            label: 'YES',
            actions: [
              { type: 'fade', kind: 'out', ms: 250 },
              { type: 'warp', mapId: 'slateport_city', x: 9, y: 20, facing: 'up' },
              { type: 'fade', kind: 'in', ms: 250 },
            ],
          },
          {
            label: 'STAY',
            actions: [{ type: 'dialogue', lines: ['Remaining atop SKY PILLAR SUMMIT.'] }],
          },
        ],
      },
    ],
  },

  script_petalburg_surf: {
    id: 'script_petalburg_surf',
    actions: [
      {
        type: 'check_flag',
        flag: 'got_hm03_surf',
        ifFalse: [
          {
            type: 'dialogue',
            speaker: 'WALLY’S DAD',
            lines: [
              'Thank you so much for helping WALLY catch his RALTS—and congratulations on defeating NORMAN!',
              'Please take HM03 SURF as our family’s thanks!',
            ],
          },
          { type: 'give_item', itemId: 'hm03_surf', quantity: 1 },
          { type: 'set_flag', flag: 'got_hm03_surf', value: true },
          { type: 'play_sfx', sfx: 'item_get' },
          {
            type: 'dialogue',
            speaker: 'WALLY’S DAD',
            lines: [
              'With the BALANCE BADGE, you can glide across ROUTES 105–109 between DEWFORD and SLATEPORT!',
            ],
          },
        ],
        ifTrue: [
          {
            type: 'dialogue',
            speaker: 'WALLY’S DAD',
            lines: [
              'Safe sailing across HOENN’s sea routes! ROUTE 105 west of DEWFORD leads all the way to SLATEPORT.',
            ],
          },
        ],
      },
    ],
  },

  script_rival_3: {
    id: 'script_rival_3',
    actions: [
      {
        type: 'check_flag',
        flag: 'rival_3_defeated',
        ifTrue: [
          {
            type: 'dialogue',
            speaker: 'MAY',
            lines: ['Use HM02 FLY to visit any town in HOENN you’ve already explored!'],
          },
        ],
        ifFalse: [
          { type: 'emote', target: 'route119_rival_3', emote: 'exclamation' },
          { type: 'play_sfx', sfx: 'exclamation' },
          {
            type: 'check_flag',
            flag: 'chose_torchic',
            ifTrue: [{ type: 'start_battle', config: { trainerId: 'rival_3_torchic' } }],
            ifFalse: [
              {
                type: 'check_flag',
                flag: 'chose_mudkip',
                ifTrue: [{ type: 'start_battle', config: { trainerId: 'rival_3_mudkip' } }],
                ifFalse: [{ type: 'start_battle', config: { trainerId: 'rival_3_treecko' } }],
              },
            ],
          },
          { type: 'set_flag', flag: 'rival_3_defeated', value: true },
          {
            type: 'dialogue',
            speaker: 'MAY',
            lines: [
              'I didn’t expect you to get THIS strong! Here—take HM02 FLY!',
              'Once you earn WINONA’s FEATHER BADGE in FORTREE CITY, you can FLY across HOENN!',
            ],
          },
          { type: 'give_item', itemId: 'hm02_fly', quantity: 1 },
          { type: 'play_sfx', sfx: 'item_get' },
        ],
      },
    ],
  },

  script_weather_castform: {
    id: 'script_weather_castform',
    actions: [
      {
        type: 'check_flag',
        flag: 'got_castform',
        ifTrue: [
          {
            type: 'dialogue',
            speaker: 'PROFESSOR',
            lines: ['CASTFORM changes its form with Sun, Rain, or Hail!'],
          },
        ],
        ifFalse: [
          {
            type: 'check_flag',
            flag: 'weather_institute_cleared',
            ifTrue: [
              {
                type: 'dialogue',
                speaker: 'PROFESSOR',
                lines: [
                  'Thank you for driving TEAM AQUA out of the WEATHER INSTITUTE!',
                  'Please accept our weather POKéMON CASTFORM as thanks!',
                ],
              },
              { type: 'give_pokemon', speciesId: 'castform', level: 25 },
              { type: 'set_flag', flag: 'got_castform', value: true },
            ],
            ifFalse: [
              {
                type: 'dialogue',
                speaker: 'PROFESSOR',
                lines: ['Please defeat that TEAM AQUA GRUNT before they steal our data!'],
              },
            ],
          },
        ],
      },
    ],
  },

  script_route120_steven: {
    id: 'script_route120_steven',
    actions: [
      {
        type: 'check_flag',
        flag: 'got_devon_scope',
        ifTrue: [
          {
            type: 'dialogue',
            speaker: 'STEVEN',
            lines: [
              'Use the DEVON SCOPE at FORTREE GYM’s entrance to reveal that invisible KECLEON!',
            ],
          },
        ],
        ifFalse: [
          {
            type: 'dialogue',
            speaker: 'STEVEN',
            lines: [
              'An invisible KECLEON was blocking the road—so I built this DEVON SCOPE!',
              'Here, take the DEVON SCOPE! It will uncover the KECLEON blocking FORTREE GYM.',
            ],
          },
          { type: 'give_item', itemId: 'devon_scope', quantity: 1 },
          { type: 'play_sfx', sfx: 'item_get' },
          { type: 'set_flag', flag: 'got_devon_scope', value: true },
        ],
      },
    ],
  },

  script_fortree_kecleon: {
    id: 'script_fortree_kecleon',
    actions: [
      {
        type: 'check_flag',
        flag: 'got_devon_scope',
        ifFalse: [
          {
            type: 'dialogue',
            lines: [
              'Something invisible is blocking the entrance to FORTREE GYM!',
              'STEVEN on ROUTE 120 east of town might have a device to reveal it.',
            ],
          },
        ],
        ifTrue: [
          {
            type: 'dialogue',
            lines: [
              'The DEVON SCOPE reacted! The startled KECLEON became visible and attacked!',
            ],
          },
          { type: 'play_sfx', sfx: 'exclamation' },
          {
            type: 'start_battle',
            config: {
              type: 'wild',
              wildSpeciesId: 'kecleon',
              wildLevel: 30,
              canRun: true,
              canCatch: true,
              bgmKey: 'wild_battle',
            },
          },
          { type: 'set_flag', flag: 'fortree_kecleon_cleared', value: true },
        ],
      },
    ],
  },

  script_winona_gym: {
    id: 'script_winona_gym',
    actions: [
      {
        type: 'check_flag',
        flag: 'feather_badge',
        ifTrue: [
          {
            type: 'dialogue',
            speaker: 'WINONA',
            lines: ['Soar eastward on ROUTE 120 toward MOSSDEEP CITY!'],
          },
        ],
        ifFalse: [
          { type: 'start_battle', config: { trainerId: 'leader_winona' } },
          { type: 'award_badge', badge: 'feather' },
          { type: 'set_flag', flag: 'feather_badge', value: true },
          { type: 'play_sfx', sfx: 'badge_get' },
          {
            type: 'dialogue',
            lines: ['Received the FEATHER BADGE from WINONA!'],
          },
          { type: 'give_item', itemId: 'tm40_aerial_ace', quantity: 1 },
          { type: 'play_sfx', sfx: 'item_get' },
          {
            type: 'dialogue',
            speaker: 'WINONA',
            lines: ['TM40 AERIAL ACE never misses its target. Use it well!'],
          },
        ],
      },
    ],
  },

  script_mossdeep_space_center: {
    id: 'script_mossdeep_space_center',
    actions: [
      {
        type: 'check_flag',
        flag: 'space_center_cleared',
        ifTrue: [
          {
            type: 'dialogue',
            speaker: 'STEVEN',
            lines: ['The SPACE CENTER is safe thanks to your courage!'],
          },
        ],
        ifFalse: [
          { type: 'start_battle', config: { trainerId: 'space_center_tabitha' } },
          { type: 'set_flag', flag: 'space_center_cleared', value: true },
          {
            type: 'dialogue',
            speaker: 'STEVEN',
            lines: [
              'Bravo! You drove TEAM MAGMA out of MOSSDEEP SPACE CENTER!',
              'Speak with me nearby to receive HM07 DIVE!',
            ],
          },
        ],
      },
    ],
  },

  script_steven_dive_gift: {
    id: 'script_steven_dive_gift',
    actions: [
      {
        type: 'check_flag',
        flag: 'got_hm07_dive',
        ifTrue: [
          {
            type: 'dialogue',
            speaker: 'STEVEN',
            lines: ['Defeat TATE & LIZA here in MOSSDEEP, then sail south to SOOTOPOLIS!'],
          },
        ],
        ifFalse: [
          {
            type: 'check_flag',
            flag: 'space_center_cleared',
            ifTrue: [
              {
                type: 'dialogue',
                speaker: 'STEVEN',
                lines: ['Please accept HM07 DIVE for helping defend the SPACE CENTER!'],
              },
              { type: 'give_item', itemId: 'hm07_dive', quantity: 1 },
              { type: 'play_sfx', sfx: 'item_get' },
              { type: 'set_flag', flag: 'got_hm07_dive', value: true },
            ],
            ifFalse: [
              {
                type: 'dialogue',
                speaker: 'STEVEN',
                lines: ['Help me stop TEAM MAGMA’s TABITHA here in the SPACE CENTER!'],
              },
            ],
          },
        ],
      },
    ],
  },

  script_tate_liza_gym: {
    id: 'script_tate_liza_gym',
    actions: [
      {
        type: 'check_flag',
        flag: 'mind_badge',
        ifTrue: [
          {
            type: 'dialogue',
            speaker: 'TATE & LIZA',
            lines: ['Head south across ROUTE 124 to reach SOOTOPOLIS CITY!'],
          },
        ],
        ifFalse: [
          { type: 'start_battle', config: { trainerId: 'leader_tate_liza' } },
          { type: 'award_badge', badge: 'mind' },
          { type: 'set_flag', flag: 'mind_badge', value: true },
          { type: 'play_sfx', sfx: 'badge_get' },
          {
            type: 'dialogue',
            lines: ['Received the MIND BADGE from TATE & LIZA!'],
          },
          { type: 'give_item', itemId: 'tm04_calm_mind', quantity: 1 },
          { type: 'play_sfx', sfx: 'item_get' },
        ],
      },
    ],
  },

  script_sootopolis_story: {
    id: 'script_sootopolis_story',
    actions: [
      {
        type: 'check_flag',
        flag: 'got_hm08_waterfall',
        ifTrue: [
          {
            type: 'dialogue',
            speaker: 'WALLACE',
            lines: [
              'Once you claim JUAN’s RAIN BADGE, climb the sea east to EVER GRANDE CITY and the POKéMON LEAGUE!',
            ],
          },
        ],
        ifFalse: [
          {
            type: 'dialogue',
            speaker: 'WALLACE',
            lines: [
              'RAYQUAZA calmed the clash above SOOTOPOLIS. Now, only my mentor JUAN stands between you and all eight BADGEs!',
              'Take HM08 WATERFALL as well—you’ll need every bit of strength at EVER GRANDE!',
            ],
          },
          { type: 'give_item', itemId: 'hm08_waterfall', quantity: 1 },
          { type: 'play_sfx', sfx: 'item_get' },
          { type: 'set_flag', flag: 'got_hm08_waterfall', value: true },
        ],
      },
    ],
  },

  script_juan_gym: {
    id: 'script_juan_gym',
    actions: [
      {
        type: 'check_flag',
        flag: 'rain_badge',
        ifTrue: [
          {
            type: 'dialogue',
            speaker: 'JUAN',
            lines: ['EVER GRANDE CITY lies east across the sea from ROUTE 124! Become CHAMPION!'],
          },
        ],
        ifFalse: [
          { type: 'start_battle', config: { trainerId: 'leader_juan' } },
          { type: 'award_badge', badge: 'rain' },
          { type: 'set_flag', flag: 'rain_badge', value: true },
          { type: 'play_sfx', sfx: 'badge_get' },
          {
            type: 'dialogue',
            lines: ['Received the RAIN BADGE from JUAN!'],
          },
          { type: 'give_item', itemId: 'tm03_water_pulse', quantity: 1 },
          { type: 'play_sfx', sfx: 'item_get' },
        ],
      },
    ],
  },

  script_ever_grande_guide: {
    id: 'script_ever_grande_guide',
    actions: [
      {
        type: 'check_flag',
        flag: 'got_hm04_strength',
        ifTrue: [
          {
            type: 'dialogue',
            speaker: 'ACE TRAINER',
            lines: [
              'Ahead lies VICTORY ROAD and the HOENN POKéMON LEAGUE!',
              'Make sure you heal at the POKéMON CENTER before entering.',
            ],
          },
        ],
        ifFalse: [
          {
            type: 'dialogue',
            speaker: 'ACE TRAINER',
            lines: [
              'Ahead lies VICTORY ROAD! Heavy boulders block some caverns inside.',
              'Take this spare HM04 STRENGTH so your team won’t get stuck!',
            ],
          },
          { type: 'give_item', itemId: 'hm04_strength', quantity: 1 },
          { type: 'play_sfx', sfx: 'item_get' },
          { type: 'set_flag', flag: 'got_hm04_strength', value: true },
        ],
      },
    ],
  },

  script_league_badge_gate: {
    id: 'script_league_badge_gate',
    actions: [
      requireAllFlags(
        [
          'stone_badge',
          'knuckle_badge',
          'dynamo_badge',
          'heat_badge',
          'balance_badge',
          'feather_badge',
          'mind_badge',
          'rain_badge',
        ],
        [
          {
            type: 'dialogue',
            speaker: 'LEAGUE GUARD',
            lines: [
              'You hold all 8 HOENN GYM BADGEs! Step through to challenge the ELITE FOUR!',
            ],
          },
        ],
        [
          {
            type: 'dialogue',
            speaker: 'LEAGUE GUARD',
            lines: [
              'Halt! You must collect all 8 HOENN BADGEs—from STONE to RAIN—before entering!',
            ],
          },
        ],
      ),
    ],
  },

  script_e4_sidney: {
    id: 'script_e4_sidney',
    actions: [
      {
        type: 'check_flag',
        flag: 'e4_sidney_defeated',
        ifTrue: [
          {
            type: 'dialogue',
            speaker: 'SIDNEY',
            lines: ['The northern door is open—PHOEBE awaits!'],
          },
        ],
        ifFalse: [
          { type: 'start_battle', config: { trainerId: 'e4_sidney' } },
          { type: 'set_flag', flag: 'e4_sidney_defeated', value: true },
          { type: 'play_sfx', sfx: 'confirm' },
        ],
      },
    ],
  },

  script_e4_phoebe: {
    id: 'script_e4_phoebe',
    actions: [
      {
        type: 'check_flag',
        flag: 'e4_phoebe_defeated',
        ifTrue: [
          {
            type: 'dialogue',
            speaker: 'PHOEBE',
            lines: ['Step northward into GLACIA’s Ice chamber!'],
          },
        ],
        ifFalse: [
          { type: 'start_battle', config: { trainerId: 'e4_phoebe' } },
          { type: 'set_flag', flag: 'e4_phoebe_defeated', value: true },
          { type: 'play_sfx', sfx: 'confirm' },
        ],
      },
    ],
  },

  script_e4_glacia: {
    id: 'script_e4_glacia',
    actions: [
      {
        type: 'check_flag',
        flag: 'e4_glacia_defeated',
        ifTrue: [
          {
            type: 'dialogue',
            speaker: 'GLACIA',
            lines: ['DRAKE stands ahead beyond the door!'],
          },
        ],
        ifFalse: [
          { type: 'start_battle', config: { trainerId: 'e4_glacia' } },
          { type: 'set_flag', flag: 'e4_glacia_defeated', value: true },
          { type: 'play_sfx', sfx: 'confirm' },
        ],
      },
    ],
  },

  script_e4_drake: {
    id: 'script_e4_drake',
    actions: [
      {
        type: 'check_flag',
        flag: 'e4_drake_defeated',
        ifTrue: [
          {
            type: 'dialogue',
            speaker: 'DRAKE',
            lines: ['Face CHAMPION WALLACE through the northern doorway!'],
          },
        ],
        ifFalse: [
          { type: 'start_battle', config: { trainerId: 'e4_drake' } },
          { type: 'set_flag', flag: 'e4_drake_defeated', value: true },
          { type: 'play_sfx', sfx: 'confirm' },
        ],
      },
    ],
  },

  script_champion_wallace: {
    id: 'script_champion_wallace',
    actions: [
      {
        type: 'check_flag',
        flag: 'champion_wallace_defeated',
        ifTrue: [
          {
            type: 'dialogue',
            speaker: 'WALLACE',
            lines: ['Step north into the HALL OF FAME!'],
          },
        ],
        ifFalse: [
          { type: 'start_battle', config: { trainerId: 'champion_wallace' } },
          { type: 'set_flag', flag: 'champion_wallace_defeated', value: true },
          { type: 'play_sfx', sfx: 'level_up' },
        ],
      },
    ],
  },

  script_hall_of_fame: {
    id: 'script_hall_of_fame',
    actions: [
      {
        type: 'dialogue',
        speaker: 'WALLACE',
        lines: [
          'Congratulations, new HOENN LEAGUE CHAMPION!',
          'Your name and your loyal POKéMON are hereby entered into the HALL OF FAME!',
        ],
      },
      { type: 'hall_of_fame' },
      { type: 'warp', mapId: 'littleroot_player_house_2f', x: 3, y: 4, facing: 'down' },
    ],
  },

  script_mart_fortree: {
    id: 'script_mart_fortree',
    actions: [
      {
        type: 'dialogue',
        speaker: 'CLERK',
        lines: ['Welcome to the FORTREE POKé MART! How may I help you?'],
      },
      {
        type: 'open_shop',
        items: [
          'great_ball',
          'ultra_ball',
          'super_potion',
          'hyper_potion',
          'antidote',
          'paralyz_heal',
          'awakening',
          'revive',
          'super_repel',
          'escape_rope',
        ],
      },
    ],
  },

  script_mart_mossdeep: {
    id: 'script_mart_mossdeep',
    actions: [
      {
        type: 'dialogue',
        speaker: 'CLERK',
        lines: ['Welcome to the MOSSDEEP POKé MART!'],
      },
      {
        type: 'open_shop',
        items: [
          'ultra_ball',
          'net_ball',
          'hyper_potion',
          'max_potion',
          'full_heal',
          'revive',
          'max_repel',
          'escape_rope',
        ],
      },
    ],
  },

  script_mart_sootopolis: {
    id: 'script_mart_sootopolis',
    actions: [
      {
        type: 'dialogue',
        speaker: 'CLERK',
        lines: ['Welcome to the SOOTOPOLIS POKé MART!'],
      },
      {
        type: 'open_shop',
        items: [
          'ultra_ball',
          'hyper_potion',
          'max_potion',
          'full_restore',
          'full_heal',
          'revive',
          'max_repel',
          'escape_rope',
        ],
      },
    ],
  },

  script_mart_verdanturf: {
    id: 'script_mart_verdanturf',
    actions: [
      {
        type: 'dialogue',
        speaker: 'CLERK',
        lines: ['Welcome to the VERDANTURF POKé MART!'],
      },
      {
        type: 'open_shop',
        items: ['great_ball', 'repeat_ball', 'super_potion', 'antidote', 'paralyz_heal', 'repel'],
      },
    ],
  },

  script_mart_lilycove_dept: {
    id: 'script_mart_lilycove_dept',
    actions: [
      {
        type: 'dialogue',
        speaker: 'CLERK',
        lines: ['Welcome to the LILYCOVE DEPARTMENT STORE! Find TMs, Balls, and rare supplies!'],
      },
      {
        type: 'open_shop',
        items: [
          'ultra_ball',
          'timer_ball',
          'hyper_potion',
          'max_potion',
          'full_restore',
          'revive',
          'max_repel',
          'fire_stone',
          'water_stone',
          'thunder_stone',
          'leaf_stone',
          'linking_cord',
          'tm14_blizzard',
          'tm25_thunder',
          'tm38_fire_blast',
        ],
      },
    ],
  },

  script_daycare_lady: {
    id: 'script_daycare_lady',
    actions: [{ type: 'custom', action: 'daycare_talk' }],
  },

  script_game_corner: {
    id: 'script_game_corner',
    actions: [{ type: 'custom', action: 'game_corner' }],
  },

  script_move_deleter: {
    id: 'script_move_deleter',
    actions: [{ type: 'custom', action: 'move_deleter' }],
  },

  script_fossil_revival: {
    id: 'script_fossil_revival',
    actions: [{ type: 'custom', action: 'fossil_revival' }],
  },

  script_rival_4: {
    id: 'script_rival_4',
    actions: [
      {
        type: 'check_flag',
        flag: 'defeated_rival_4',
        ifFalse: [
          { type: 'emote', target: 'lilycove_rival', emote: 'exclamation' },
          { type: 'play_sfx', sfx: 'exclamation' },
          { type: 'start_battle', config: { trainerId: 'rival_4' } },
          { type: 'set_flag', flag: 'defeated_rival_4', value: true },
        ],
        ifTrue: [
          {
            type: 'dialogue',
            speaker: 'MAY',
            lines: ['Good luck exploring MT. PYRE and LILYCOVE COVE!'],
          },
        ],
      },
    ],
  },

  script_trick_master: {
    id: 'script_trick_master',
    actions: [
      {
        type: 'check_flag',
        flag: 'trick_house_cleared',
        ifFalse: [
          {
            type: 'dialogue',
            speaker: 'TRICK MASTER',
            lines: [
              'AHAHA! You cracked my puzzle room! Here is your Rare Candy & TM12 TAUNT reward!',
            ],
          },
          { type: 'give_item', itemId: 'rare_candy', quantity: 1 },
          { type: 'give_item', itemId: 'tm12_taunt', quantity: 1 },
          { type: 'play_sfx', sfx: 'item_get' },
          { type: 'set_flag', flag: 'trick_house_cleared', value: true },
        ],
        ifTrue: [
          {
            type: 'dialogue',
            speaker: 'TRICK MASTER',
            lines: ['Wait till I build an even trickier contraption next time!'],
          },
        ],
      },
    ],
  },

  script_new_mauville_generator: {
    id: 'script_new_mauville_generator',
    actions: [
      {
        type: 'check_flag',
        flag: 'new_mauville_cleared',
        ifFalse: [
          {
            type: 'dialogue',
            speaker: 'GENERATOR',
            lines: ['You powered down NEW MAUVILLE’s overloaded generator!'],
          },
          { type: 'give_item', itemId: 'tm24_thunderbolt', quantity: 1 },
          { type: 'play_sfx', sfx: 'item_get' },
          { type: 'set_flag', flag: 'new_mauville_cleared', value: true },
        ],
        ifTrue: [
          {
            type: 'dialogue',
            speaker: 'GENERATOR',
            lines: ['NEW MAUVILLE’s power readings are completely stable.'],
          },
        ],
      },
    ],
  },

  script_abandoned_ship_captain: {
    id: 'script_abandoned_ship_captain',
    actions: [
      {
        type: 'check_flag',
        flag: 'got_deep_sea_gear',
        ifFalse: [
          {
            type: 'dialogue',
            speaker: 'CAPT. STERN AIDE',
            lines: [
              'You found the SCANNER aboard S.S. CACTUS! Take these rare evolutionary items from SLATEPORT HARBOR!',
            ],
          },
          { type: 'give_item', itemId: 'deep_sea_tooth', quantity: 1 },
          { type: 'give_item', itemId: 'deep_sea_scale', quantity: 1 },
          { type: 'play_sfx', sfx: 'item_get' },
          { type: 'set_flag', flag: 'got_deep_sea_gear', value: true },
        ],
        ifTrue: [
          {
            type: 'dialogue',
            speaker: 'CAPT. STERN AIDE',
            lines: ['Clamperl evolves with DEEP SEA TOOTH or DEEP SEA SCALE!'],
          },
        ],
      },
    ],
  },

  script_mt_pyre_summit: {
    id: 'script_mt_pyre_summit',
    actions: [
      {
        type: 'check_flag',
        flag: 'mt_pyre_cleared',
        ifFalse: [
          {
            type: 'dialogue',
            speaker: 'ELDER',
            lines: [
              'Oh no! TEAM AQUA’s leader ARCHIE stole the RED ORB, and TEAM MAGMA’s MAXIE took the BLUE ORB!',
              'Take this MAGMA EMBLEM—use it on JAGGED PASS to stop TEAM MAGMA before they awaken GROUDON!',
            ],
          },
          { type: 'give_item', itemId: 'magma_emblem', quantity: 1 },
          { type: 'give_item', itemId: 'red_orb', quantity: 1 },
          { type: 'play_sfx', sfx: 'item_get' },
          { type: 'set_flag', flag: 'mt_pyre_cleared', value: true },
        ],
        ifTrue: [
          {
            type: 'dialogue',
            speaker: 'ELDER',
            lines: [
              'Head to JAGGED PASS’s Magma Hideout and then LILYCOVE’s Aqua Hideout!',
            ],
          },
        ],
      },
    ],
  },

  script_magma_hideout_maxie: {
    id: 'script_magma_hideout_maxie',
    actions: [
      {
        type: 'check_flag',
        flag: 'magma_hideout_cleared',
        ifFalse: [
          { type: 'start_battle', config: { trainerId: 'magma_hideout_maxie' } },
          { type: 'play_sfx', sfx: 'cry' },
          {
            type: 'dialogue',
            speaker: 'MAXIE',
            lines: [
              'GROUDON broke free into the magma! I have to stop ARCHIE at SLATEPORT HARBOR!',
            ],
          },
          { type: 'set_flag', flag: 'magma_hideout_cleared', value: true },
        ],
        ifTrue: [
          {
            type: 'dialogue',
            lines: ['Only hardened magma remains where GROUDON once slept.'],
          },
        ],
      },
    ],
  },

  script_aqua_hideout_matt: {
    id: 'script_aqua_hideout_matt',
    actions: [
      {
        type: 'check_flag',
        flag: 'aqua_hideout_cleared',
        ifFalse: [
          { type: 'start_battle', config: { trainerId: 'aqua_hideout_matt' } },
          {
            type: 'dialogue',
            speaker: 'MATT',
            lines: [
              'BOSS ARCHIE already dove in the sub! Use HM07 DIVE near ROUTE 128 to reach SEAFLOOR CAVERN!',
            ],
          },
          { type: 'set_flag', flag: 'aqua_hideout_cleared', value: true },
        ],
        ifTrue: [
          {
            type: 'dialogue',
            speaker: 'MATT',
            lines: ['The submarine dock is empty... BOSS ARCHIE went down to ROUTE 128!'],
          },
        ],
      },
    ],
  },

  script_seafloor_cavern_archie: {
    id: 'script_seafloor_cavern_archie',
    actions: [
      {
        type: 'check_flag',
        flag: 'seafloor_cavern_cleared',
        ifFalse: [
          { type: 'start_battle', config: { trainerId: 'seafloor_cavern_archie' } },
          { type: 'play_sfx', sfx: 'cry' },
          {
            type: 'dialogue',
            speaker: 'ARCHIE',
            lines: [
              'Gwah! KYOGRE went berserk and headed to SOOTOPOLIS CITY! Let’s surface immediately!',
            ],
          },
          { type: 'set_flag', flag: 'seafloor_cavern_cleared', value: true },
          { type: 'set_flag', flag: 'sootopolis_crisis_awakened', value: true },
        ],
        ifTrue: [
          {
            type: 'dialogue',
            lines: ['The ancient seabed chamber trembles with residual ocean energy.'],
          },
        ],
      },
    ],
  },

  script_cave_of_origin_wallace: {
    id: 'script_cave_of_origin_wallace',
    actions: [
      {
        type: 'check_flag',
        flag: 'sootopolis_crisis_resolved',
        ifFalse: [
          {
            type: 'dialogue',
            speaker: 'WALLACE',
            lines: [
              'GROUDON and KYOGRE are tearing HOENN’s weather apart outside SOOTOPOLIS!',
              'Only RAYQUAZA atop SKY PILLAR (east via ROUTE 131 / PACIFIDLOG TOWN) can calm them!',
            ],
          },
          { type: 'set_flag', flag: 'talked_wallace_origin', value: true },
        ],
        ifTrue: [
          {
            type: 'dialogue',
            speaker: 'WALLACE',
            lines: ['SOOTOPOLIS is peaceful again thanks to you and RAYQUAZA!'],
          },
        ],
      },
    ],
  },

  script_sootopolis_clash_groudon: {
    id: 'script_sootopolis_clash_groudon',
    actions: [
      { type: 'play_sfx', sfx: 'cry' },
      {
        type: 'dialogue',
        speaker: 'GROUDON',
        lines: ['Grrroooaaah!! (Speak to WALLACE inside CAVE OF ORIGIN to summon RAYQUAZA!)'],
      },
    ],
  },

  script_sootopolis_clash_kyogre: {
    id: 'script_sootopolis_clash_kyogre',
    actions: [
      { type: 'play_sfx', sfx: 'cry' },
      {
        type: 'dialogue',
        speaker: 'KYOGRE',
        lines: ['Kyyyoooaah!! (Speak to WALLACE inside CAVE OF ORIGIN to summon RAYQUAZA!)'],
      },
    ],
  },

  script_battle_tower_challenge: {
    id: 'script_battle_tower_challenge',
    actions: [
      {
        type: 'dialogue',
        speaker: 'ATTENDANT',
        lines: [
          'Welcome to the BATTLE TOWER! Defeat 3 Frontier Challengers—ending with SALON MAIDEN ANABEL—to earn 10 BP!',
        ],
      },
      {
        type: 'choice',
        prompt: 'Begin a 3-Round Battle Tower Challenge?',
        options: [
          {
            label: 'YES',
            actions: [
              { type: 'heal_party' },
              { type: 'start_battle', config: { trainerId: 'frontier_tower_ace_1' } },
              { type: 'heal_party' },
              { type: 'start_battle', config: { trainerId: 'frontier_tower_ace_2' } },
              { type: 'heal_party' },
              { type: 'start_battle', config: { trainerId: 'frontier_anabel' } },
              { type: 'heal_party' },
              { type: 'custom', action: 'battle_tower_reward' },
            ],
          },
          { label: 'NO', actions: [] },
        ],
      },
    ],
  },

  script_terra_cave_groudon: {
    id: 'script_terra_cave_groudon',
    actions: [
      {
        type: 'check_flag',
        flag: 'groudon_caught',
        ifFalse: [
          { type: 'play_sfx', sfx: 'cry' },
          { type: 'dialogue', speaker: 'GROUDON', lines: ['Grrroooaaah!! The Continent POKéMON!'] },
          {
            type: 'start_battle',
            config: {
              type: 'wild',
              wildSpeciesId: 'groudon',
              wildLevel: 70,
              canRun: true,
              canCatch: true,
              weather: 'sun',
              bgKey: 'cave',
              bgmKey: 'kyogre_groudon',
            },
          },
          { type: 'set_flag', flag: 'groudon_caught', value: true },
        ],
        ifTrue: [
          { type: 'dialogue', lines: ['The scorching magma basin is quiet.'] },
        ],
      },
    ],
  },

  script_marine_cave_kyogre: {
    id: 'script_marine_cave_kyogre',
    actions: [
      {
        type: 'check_flag',
        flag: 'kyogre_caught',
        ifFalse: [
          { type: 'play_sfx', sfx: 'cry' },
          { type: 'dialogue', speaker: 'KYOGRE', lines: ['Kyyyoooaah!! The Sea Basin POKéMON!'] },
          {
            type: 'start_battle',
            config: {
              type: 'wild',
              wildSpeciesId: 'kyogre',
              wildLevel: 70,
              canRun: true,
              canCatch: true,
              weather: 'rain',
              bgKey: 'water',
              bgmKey: 'kyogre_groudon',
            },
          },
          { type: 'set_flag', flag: 'kyogre_caught', value: true },
        ],
        ifTrue: [
          { type: 'dialogue', lines: ['The underwater cavern ripples gently.'] },
        ],
      },
    ],
  },

  script_southern_island_latios: {
    id: 'script_southern_island_latios',
    actions: [
      {
        type: 'check_flag',
        flag: 'southern_island_latios_caught',
        ifFalse: [
          { type: 'play_sfx', sfx: 'cry' },
          { type: 'dialogue', speaker: 'LATIOS', lines: ['Shyaaah!! The Eon POKéMON appears!'] },
          {
            type: 'start_battle',
            config: {
              type: 'wild',
              wildSpeciesId: 'latios',
              wildLevel: 50,
              canRun: true,
              canCatch: true,
              bgKey: 'grass',
              bgmKey: 'legendary_battle',
            },
          },
          { type: 'set_flag', flag: 'southern_island_latios_caught', value: true },
        ],
        ifTrue: [
          { type: 'dialogue', lines: ['The Southern Island pedestal gleams softly.'] },
        ],
      },
    ],
  },

  script_frontier_bp_exchange: {
    id: 'script_frontier_bp_exchange',
    actions: [{ type: 'custom', action: 'frontier_bp_exchange' }],
  },

  script_desert_ruins_regirock: {
    id: 'script_desert_ruins_regirock',
    actions: [
      {
        type: 'check_flag',
        flag: 'regirock_caught',
        ifFalse: [
          { type: 'play_sfx', sfx: 'cry' },
          { type: 'dialogue', speaker: 'REGIROCK', lines: ['...Bzzt-zzt!!'] },
          {
            type: 'start_battle',
            config: {
              type: 'wild',
              wildSpeciesId: 'regirock',
              wildLevel: 40,
              canRun: true,
              canCatch: true,
              bgKey: 'cave',
              bgmKey: 'legendary_battle',
            },
          },
          { type: 'set_flag', flag: 'regirock_caught', value: true },
        ],
        ifTrue: [{ type: 'dialogue', lines: ['The stone chamber is silent.'] }],
      },
    ],
  },

  script_island_cave_regice: {
    id: 'script_island_cave_regice',
    actions: [
      {
        type: 'check_flag',
        flag: 'regice_caught',
        ifFalse: [
          { type: 'play_sfx', sfx: 'cry' },
          { type: 'dialogue', speaker: 'REGICE', lines: ['...Krr-krr!!'] },
          {
            type: 'start_battle',
            config: {
              type: 'wild',
              wildSpeciesId: 'regice',
              wildLevel: 40,
              canRun: true,
              canCatch: true,
              bgKey: 'cave',
              bgmKey: 'legendary_battle',
            },
          },
          { type: 'set_flag', flag: 'regice_caught', value: true },
        ],
        ifTrue: [{ type: 'dialogue', lines: ['Cold air lingers inside the silent chamber.'] }],
      },
    ],
  },

  script_ancient_tomb_registeel: {
    id: 'script_ancient_tomb_registeel',
    actions: [
      {
        type: 'check_flag',
        flag: 'registeel_caught',
        ifFalse: [
          { type: 'play_sfx', sfx: 'cry' },
          { type: 'dialogue', speaker: 'REGISTEEL', lines: ['...Bzzzzt!!'] },
          {
            type: 'start_battle',
            config: {
              type: 'wild',
              wildSpeciesId: 'registeel',
              wildLevel: 40,
              canRun: true,
              canCatch: true,
              bgKey: 'cave',
              bgmKey: 'legendary_battle',
            },
          },
          { type: 'set_flag', flag: 'registeel_caught', value: true },
        ],
        ifTrue: [{ type: 'dialogue', lines: ['Only faint metallic echoes remain.'] }],
      },
    ],
  },

  script_birth_island_deoxys: {
    id: 'script_birth_island_deoxys',
    actions: [
      {
        type: 'check_flag',
        flag: 'deoxys_caught',
        ifFalse: [
          { type: 'play_sfx', sfx: 'cry' },
          { type: 'dialogue', speaker: 'DEOXYS', lines: ['...Ggyyooohhh!! The DNA POKéMON!'] },
          {
            type: 'start_battle',
            config: {
              type: 'wild',
              wildSpeciesId: 'deoxys',
              wildLevel: 30,
              canRun: true,
              canCatch: true,
              bgKey: 'sand',
              bgmKey: 'legendary_battle',
            },
          },
          { type: 'set_flag', flag: 'deoxys_caught', value: true },
        ],
        ifTrue: [{ type: 'dialogue', lines: ['The eerie obsidian triangle sits motionless.'] }],
      },
    ],
  },
};
