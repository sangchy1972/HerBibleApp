import type { UILanguageCode } from '../state/UILanguageContext';

// Original Daily Bible Affirmations curated specifically for Her Bible across
// all 7 supported UI languages (zero borrowed competitor copy).

export type AffirmationCategory = 'all' | 'peace' | 'worth' | 'strength' | 'rest';

export interface BibleAffirmation {
  id: string;
  category: Exclude<AffirmationCategory, 'all'>;
  verseRef: string;
  bookSlug: string;
  chapter: number;
  verse: number;
  text: Record<UILanguageCode, string>;
}

export const AFFIRMATION_CATEGORIES: readonly { id: AffirmationCategory; labelKey: string }[] = [
  { id: 'all',      labelKey: 'affirmations.cat.all' },
  { id: 'peace',    labelKey: 'affirmations.cat.peace' },
  { id: 'worth',    labelKey: 'affirmations.cat.worth' },
  { id: 'strength', labelKey: 'affirmations.cat.strength' },
  { id: 'rest',     labelKey: 'affirmations.cat.rest' },
];

export const BIBLE_AFFIRMATIONS: readonly BibleAffirmation[] = [
  {
    id: 'aff-01',
    category: 'peace',
    verseRef: 'Philippians 4:7',
    bookSlug: 'philippians',
    chapter: 4,
    verse: 7,
    text: {
      en: 'God’s peace guards my heart and quiets every anxious thought today.',
      'zh-Hans': '神的平安今天保守我的心怀意念，平息一切忧虑。',
      'zh-Hant': '神的平安今天保守我的心懷意念，平息一切憂慮。',
      es: 'La paz de Dios guarda mi corazón y calma cada pensamiento ansioso hoy.',
      pt: 'A paz de Deus guarda o meu coração e acalma cada pensamento ansioso hoje.',
      de: 'Gottes Friede bewahrt mein Herz und beruhigt heute jeden sorgenvollen Gedanken.',
      fr: 'La paix de Dieu garde mon cœur et apaise chaque pensée anxieuse aujourd’hui.',
    },
  },
  {
    id: 'aff-02',
    category: 'worth',
    verseRef: 'Psalm 139:14',
    bookSlug: 'psalms',
    chapter: 139,
    verse: 14,
    text: {
      en: 'I am fearfully and wonderfully made, deeply loved before I do a single thing.',
      'zh-Hans': '我的受造奇妙可畏，在我做任何事之前已被深深爱着。',
      'zh-Hant': '我的受造奇妙可畏，在我做任何事之前已被深深愛著。',
      es: 'Fui creada de manera admirable y soy profundamente amada tal como soy.',
      pt: 'Fui criada de forma admirável e sou profundamente amada antes de qualquer conquista.',
      de: 'Ich bin wunderbar gemacht und tief geliebt, noch bevor ich etwas leiste.',
      fr: 'Je suis une créature merveilleuse, profondément aimée avant même d’agir.',
    },
  },
  {
    id: 'aff-03',
    category: 'strength',
    verseRef: 'Isaiah 41:10',
    bookSlug: 'isaiah',
    chapter: 41,
    verse: 10,
    text: {
      en: 'I do not walk into today alone; the Lord upholds me with His righteous right hand.',
      'zh-Hans': '我今天并不孤单，主必用公义的右手扶持我。',
      'zh-Hant': '我今天並不孤單，主必用公義的右手扶持我。',
      es: 'No camino sola hoy; el Señor me sostiene con su diestra fiel.',
      pt: 'Não caminho sozinha hoje; o Senhor me sustenta com a sua mão fiel.',
      de: 'Ich gehe heute nicht allein; der Herr hält mich mit seiner treuen Hand.',
      fr: 'Je ne marche pas seule aujourd’hui ; le Seigneur me soutient de sa main fidèle.',
    },
  },
  {
    id: 'aff-04',
    category: 'rest',
    verseRef: 'Matthew 11:28',
    bookSlug: 'matthew',
    chapter: 11,
    verse: 28,
    text: {
      en: 'I can set down what feels too heavy—Jesus invites my weary soul to rest.',
      'zh-Hans': '我可以放下过于沉重的担子，耶稣邀请我疲惫的灵魂得享安息。',
      'zh-Hant': '我可以放下過於沉重的擔子，耶穌邀請我疲憊的靈魂得享安息。',
      es: 'Puedo soltar lo que pesa demasiado; Jesús invita a mi alma cansada a descansar.',
      pt: 'Posso entregar o que pesa demais; Jesus convida minha alma cansada ao descanso.',
      de: 'Ich darf abgeben, was zu schwer ist – Jesus schenkt meiner Seele Ruhe.',
      fr: 'Je peux déposer ce qui pèse trop lourd : Jésus invite mon âme au repos.',
    },
  },
  {
    id: 'aff-05',
    category: 'peace',
    verseRef: 'Psalm 46:10',
    bookSlug: 'psalms',
    chapter: 46,
    verse: 10,
    text: {
      en: 'I pause and breathe deeply; God is already at work in what I cannot yet see.',
      'zh-Hans': '我安静深呼吸，在我尚未看见的地方，神已经动工。',
      'zh-Hant': '我安靜深呼吸，在我尚未看見的地方，神已經動工。',
      es: 'Hago una pausa y respiro hondo; Dios ya obra donde aún no alcanzo a ver.',
      pt: 'Faço uma pausa e respiro fundo; Deus já está agindo onde ainda não vejo.',
      de: 'Ich halte inne und atme auf; Gott wirkt längst dort, wo ich es noch nicht sehe.',
      fr: 'Je fais silence et je respire ; Dieu agit déjà là où je ne vois pas encore.',
    },
  },
  {
    id: 'aff-06',
    category: 'worth',
    verseRef: 'Zephaniah 3:17',
    bookSlug: 'zephaniah',
    chapter: 3,
    verse: 17,
    text: {
      en: 'The Lord delights in me and quiets my heart with His steadfast love.',
      'zh-Hans': '主因我欢欣喜乐，必默然爱我，使我的心平静安稳。',
      'zh-Hant': '主因我歡欣喜樂，必默然愛我，使我的心平靜安穩。',
      es: 'El Señor se goza en mí y aquieta mi corazón con su amor fiel.',
      pt: 'O Senhor se alegra em mim e acalma o meu coração com o seu amor fiel.',
      de: 'Der Herr freut sich über mich und schenkt meinem Herzen Stille in seiner Liebe.',
      fr: 'Le Seigneur trouve sa joie en moi et apaise mon cœur par son amour fidèle.',
    },
  },
  {
    id: 'aff-07',
    category: 'strength',
    verseRef: 'Proverbs 31:25',
    bookSlug: 'proverbs',
    chapter: 31,
    verse: 25,
    text: {
      en: 'Clothed in grace and quiet strength, I can smile at the days to come.',
      'zh-Hans': '我以恩典与柔和的力量为衣，可以坦然微笑面对未来的日子。',
      'zh-Hant': '我以恩典與柔和的力量為衣，可以坦然微笑面對未來的日子。',
      es: 'Vestida de gracia y fortaleza serena, puedo sonreír ante los días por venir.',
      pt: 'Vestida de graça e força serena, posso sorrir diante dos dias que virão.',
      de: 'In Gnade und ruhiger Stärke gekleidet, darf ich den kommenden Tagen getrost begegnen.',
      fr: 'Revêtue de grâce et de force douce, je peux sourire aux jours à venir.',
    },
  },
  {
    id: 'aff-08',
    category: 'rest',
    verseRef: 'Psalm 23:2-3',
    bookSlug: 'psalms',
    chapter: 23,
    verse: 2,
    text: {
      en: 'My Shepherd leads me beside still waters and gently restores my soul.',
      'zh-Hans': '我的牧者领我在可安歇的水边，温柔地使我的灵魂苏醒。',
      'zh-Hant': '我的牧者領我在可安歇的水邊，溫柔地使我的靈魂甦醒。',
      es: 'Mi Pastor me guía junto a aguas de reposo y restaura mi alma con ternura.',
      pt: 'O meu Pastor me guia junto a águas tranquilas e restaura a minha alma.',
      de: 'Mein Hirte führt mich an stille Wasser und erquickt meine Seele sanft.',
      fr: 'Mon Berger me conduit près des eaux paisibles et restaure doucement mon âme.',
    },
  },
  {
    id: 'aff-09',
    category: 'peace',
    verseRef: 'John 14:27',
    bookSlug: 'john',
    chapter: 14,
    verse: 27,
    text: {
      en: 'I receive the peace Jesus gives—steady, unhurried, and untouched by fear.',
      'zh-Hans': '我领受耶稣所赐的平安——安稳、从容，不被惧怕动摇。',
      'zh-Hant': '我領受耶穌所賜的平安——安穩、從容，不被懼怕動搖。',
      es: 'Recibo la paz que Jesús da: firme, serena y libre de temor.',
      pt: 'Recebo a paz que Jesus dá: firme, tranquila e livre do medo.',
      de: 'Ich empfange den Frieden Jesu – beständig, ruhig und frei von Angst.',
      fr: 'Je reçois la paix que Jésus donne : stable, sereine et libérée de la peur.',
    },
  },
  {
    id: 'aff-10',
    category: 'worth',
    verseRef: 'Lamentations 3:22-23',
    bookSlug: 'lamentations',
    chapter: 3,
    verse: 22,
    text: {
      en: 'Yesterday’s mistakes do not define me; God’s mercies are brand new this morning.',
      'zh-Hans': '昨日的软弱不定义我，神的怜悯每早晨都是崭新的。',
      'zh-Hant': '昨日的軟弱不定義我，神的憐憫每早晨都是嶄新的。',
      es: 'Los errores de ayer no me definen; la misericordia de Dios es nueva cada mañana.',
      pt: 'Os erros de ontem não me definem; as misericórdias de Deus se renovam cada manhã.',
      de: 'Die Fehler von gestern bestimmen mich nicht; Gottes Barmherzigkeit ist jeden Morgen neu.',
      fr: 'Les erreurs d’hier ne me définissent pas ; les bontés de Dieu se renouvellent chaque matin.',
    },
  },
  {
    id: 'aff-11',
    category: 'strength',
    verseRef: '2 Corinthians 12:9',
    bookSlug: 'ii-corinthians',
    chapter: 12,
    verse: 9,
    text: {
      en: 'I do not need to have it all together; God’s grace is more than enough in my weakness.',
      'zh-Hans': '我不需要事事完美；在我的软弱上，神的恩典完全够用。',
      'zh-Hant': '我不需要事事完美；在我的軟弱上，神的恩典完全夠用。',
      es: 'No necesito poder con todo; la gracia de Dios me basta en mi debilidad.',
      pt: 'Não preciso dar conta de tudo; a graça de Deus me basta na minha fraqueza.',
      de: 'Ich muss nicht alles allein schaffen; Gottes Gnade genügt in meiner Schwachheit.',
      fr: 'Je n’ai pas besoin d’être parfaite ; la grâce de Dieu suffit dans ma faiblesse.',
    },
  },
  {
    id: 'aff-12',
    category: 'rest',
    verseRef: 'Psalm 4:8',
    bookSlug: 'psalms',
    chapter: 4,
    verse: 8,
    text: {
      en: 'I can lie down in peace and sleep, for You alone keep me dwelling in safety.',
      'zh-Hans': '我可以安然躺下睡觉，因为独有你使我安然居住。',
      'zh-Hant': '我可以安然躺下睡覺，因為獨有你使我安然居住。',
      es: 'En paz me acuesto y duermo, porque solo Tú me haces vivir confiada.',
      pt: 'Em paz me deito e durmo, porque só Tu me fazes habitar em segurança.',
      de: 'In Frieden lege ich mich nieder und schlafe, denn du allein lässt mich sicher wohnen.',
      fr: 'Je me couche et je m’endors en paix, car toi seul me fais demeurer en sécurité.',
    },
  },
];

export function filterAffirmations(category: AffirmationCategory): readonly BibleAffirmation[] {
  if (category === 'all') return BIBLE_AFFIRMATIONS;
  return BIBLE_AFFIRMATIONS.filter(a => a.category === category);
}
