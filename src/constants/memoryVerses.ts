// Curated 7-language public-domain Scripture Memory verse bank (v1.8.0 A2).
// Texts come from public-domain classic translations matching the app's corpus:
// KJV (en), 和合本 1919 (zh-Hans / zh-Hant), Reina-Valera 1909 (es),
// Almeida (pt), Lutherbibel 1912 (de), Louis Segond 1910 (fr).

import type { UILanguageCode } from '../state/UILanguageContext';

export type MemoryThemeId = 'peace' | 'strength' | 'identity' | 'hope';

export interface MemoryVerseEntry {
  id: string;
  theme: MemoryThemeId;
  ref: Record<UILanguageCode, string>;
  text: Record<UILanguageCode, string>;
}

export const MEMORY_VERSES: readonly MemoryVerseEntry[] = [
  {
    id: 'psalm-23-1',
    theme: 'peace',
    ref: {
      en: 'Psalm 23:1',
      'zh-Hans': '诗篇 23:1',
      'zh-Hant': '詩篇 23:1',
      es: 'Salmos 23:1',
      pt: 'Salmos 23:1',
      de: 'Psalm 23,1',
      fr: 'Psaume 23:1',
    },
    text: {
      en: 'The LORD is my shepherd; I shall not want.',
      'zh-Hans': '耶和华是我的牧者，我必不至缺乏。',
      'zh-Hant': '耶和華是我的牧者，我必不致缺乏。',
      es: 'Jehová es mi pastor; nada me faltará.',
      pt: 'O Senhor é o meu pastor; nada me faltará.',
      de: 'Der HERR ist mein Hirte; mir wird nichts mangeln.',
      fr: 'L’Éternel est mon berger: je ne manquerai de rien.',
    },
  },
  {
    id: 'phil-4-6-7',
    theme: 'peace',
    ref: {
      en: 'Philippians 4:6-7',
      'zh-Hans': '腓立比书 4:6-7',
      'zh-Hant': '腓立比書 4:6-7',
      es: 'Filipenses 4:6-7',
      pt: 'Filipenses 4:6-7',
      de: 'Philipper 4,6-7',
      fr: 'Philippiens 4:6-7',
    },
    text: {
      en: 'Be careful for nothing; but in every thing by prayer and supplication with thanksgiving let your requests be made known unto God.',
      'zh-Hans': '应当一无挂虑，只要凡事藉着祷告、祈求和感谢，将你们所要的告诉神。',
      'zh-Hant': '應當一無掛慮，只要凡事藉著禱告、祈求和感謝，將你們所要的告訴神。',
      es: 'Por nada estéis afanosos; sino sean notorias vuestras peticiones delante de Dios en toda oración y ruego, con hacimiento de gracias.',
      pt: 'Não estejais inquietos por coisa alguma; antes as vossas petições sejam em tudo conhecidas diante de Deus pela oração e súplica, com ação de graças.',
      de: 'Sorget nichts! sondern in allen Dingen lasset eure Bitten im Gebet und Flehen mit Danksagung vor Gott kundwerden.',
      fr: 'Ne vous inquiétez de rien; mais en toute chose faites connaître vos besoins à Dieu par des prières et des supplications, avec des actions de grâces.',
    },
  },
  {
    id: 'john-14-27',
    theme: 'peace',
    ref: {
      en: 'John 14:27',
      'zh-Hans': '约翰福音 14:27',
      'zh-Hant': '約翰福音 14:27',
      es: 'Juan 14:27',
      pt: 'João 14:27',
      de: 'Johannes 14,27',
      fr: 'Jean 14:27',
    },
    text: {
      en: 'Peace I leave with you, my peace I give unto you: let not your heart be troubled, neither let it be afraid.',
      'zh-Hans': '我留下平安给你们，我将我的平安赐给你们。你们心里不要忧愁，也不要胆怯。',
      'zh-Hant': '我留下平安給你們，我將我的平安賜給你們。你們心裡不要憂愁，也不要膽怯。',
      es: 'La paz os dejo, mi paz os doy: no se turbe vuestro corazón, ni tenga miedo.',
      pt: 'Deixo-vos a paz, a minha paz vos dou; não se turbe o vosso coração, nem se atemorize.',
      de: 'Den Frieden lasse ich euch, meinen Frieden gebe ich euch. Euer Herz erschrecke nicht und fürchte sich nicht.',
      fr: 'Je vous laisse la paix, je vous donne ma paix. Que votre cœur ne se trouble point, et ne s’alarme point.',
    },
  },
  {
    id: 'isa-41-10',
    theme: 'strength',
    ref: {
      en: 'Isaiah 41:10',
      'zh-Hans': '以赛亚书 41:10',
      'zh-Hant': '以賽亞書 41:10',
      es: 'Isaías 41:10',
      pt: 'Isaías 41:10',
      de: 'Jesaja 41,10',
      fr: 'Ésaïe 41:10',
    },
    text: {
      en: 'Fear thou not; for I am with thee: be not dismayed; for I am thy God: I will strengthen thee; yea, I will help thee.',
      'zh-Hans': '你不要害怕，因为我与你同在；不要惊惶，因为我是你的神。我必坚固你，我必帮助你。',
      'zh-Hant': '你不要害怕，因為我與你同在；不要驚惶，因為我是你的神。我必堅固你，我必幫助你。',
      es: 'No temas, que yo soy contigo; no desmayes, que yo soy tu Dios que te esfuerzo: siempre te ayudaré.',
      pt: 'Não temas, porque eu sou contigo; não te assombres, porque eu sou teu Deus; eu te fortaleço, e te ajudo.',
      de: 'Fürchte dich nicht, ich bin mit dir; weiche nicht, denn ich bin dein Gott; ich stärke dich, ich helfe dir auch.',
      fr: 'Ne crains rien, car je suis avec toi; ne promène pas des regards inquiets, car je suis ton Dieu; je te fortifie, je viens à ton secours.',
    },
  },
  {
    id: 'phil-4-13',
    theme: 'strength',
    ref: {
      en: 'Philippians 4:13',
      'zh-Hans': '腓立比书 4:13',
      'zh-Hant': '腓立比書 4:13',
      es: 'Filipenses 4:13',
      pt: 'Filipenses 4:13',
      de: 'Philipper 4,13',
      fr: 'Philippiens 4:13',
    },
    text: {
      en: 'I can do all things through Christ which strengtheneth me.',
      'zh-Hans': '我靠着那加给我力量的，凡事都能做。',
      'zh-Hant': '我靠著那加給我力量的，凡事都能做。',
      es: 'Todo lo puedo en Cristo que me fortalece.',
      pt: 'Posso todas as coisas em Cristo que me fortalece.',
      de: 'Ich vermag alles durch den, der mich mächtig macht, Christus.',
      fr: 'Je puis tout par celui qui me fortifie.',
    },
  },
  {
    id: 'josh-1-9',
    theme: 'strength',
    ref: {
      en: 'Joshua 1:9',
      'zh-Hans': '约书亚记 1:9',
      'zh-Hant': '約書亞記 1:9',
      es: 'Josué 1:9',
      pt: 'Josué 1:9',
      de: 'Josua 1,9',
      fr: 'Josué 1:9',
    },
    text: {
      en: 'Be strong and of a good courage; be not afraid, neither be thou dismayed: for the LORD thy God is with thee whithersoever thou goest.',
      'zh-Hans': '你当刚强壮胆，不要惧怕，也不要惊惶，因为你无论往哪里去，耶和华你的神必与你同在。',
      'zh-Hant': '你當剛強壯膽，不要懼怕，也不要驚惶，因為你無論往哪裡去，耶和華你的神必與你同在。',
      es: 'Esfuérzate y sé valiente; no temas ni desmayes, porque Jehová tu Dios será contigo en donde quiera que fueres.',
      pt: 'Esforça-te, e tem bom ânimo; não temas, nem te espantes; porque o Senhor teu Deus é contigo, por onde quer que andares.',
      de: 'Sei getrost und unverzagt, laß dir nicht grauen und entsetze dich nicht; denn der HERR, dein Gott, ist mit dir in allem, was du tun wirst.',
      fr: 'Fortifie-toi et prends courage; ne t’effraie point et ne t’épouvante point, car l’Éternel, ton Dieu, est avec toi dans tout ce que tu entreprendras.',
    },
  },
  {
    id: 'psalm-139-14',
    theme: 'identity',
    ref: {
      en: 'Psalm 139:14',
      'zh-Hans': '诗篇 139:14',
      'zh-Hant': '詩篇 139:14',
      es: 'Salmos 139:14',
      pt: 'Salmos 139:14',
      de: 'Psalm 139,14',
      fr: 'Psaume 139:14',
    },
    text: {
      en: 'I will praise thee; for I am fearfully and wonderfully made: marvellous are thy works; and that my soul knoweth right well.',
      'zh-Hans': '我要称谢你，因我受造奇妙可畏；你的作为奇妙，这是我心深知道的。',
      'zh-Hant': '我要稱謝你，因我受造奇妙可畏；你的作為奇妙，這是我心深知道的。',
      es: 'Te alabaré; porque formidables, maravillosas son tus obras: estoy maravillado, y mi alma lo conoce mucho.',
      pt: 'Eu te louvarei, porque de um modo assombroso, e tão maravilhoso fui feito; maravilhosas são as tuas obras, e a minha alma o sabe muito bem.',
      de: 'Ich danke dir darüber, daß ich wunderbar gemacht bin; wunderbar sind deine Werke, und das erkennt meine Seele wohl.',
      fr: 'Je te loue de ce que je suis une créature si merveilleuse. Tes œuvres sont admirables, et mon âme le reconnaît bien.',
    },
  },
  {
    id: 'prov-31-25',
    theme: 'identity',
    ref: {
      en: 'Proverbs 31:25',
      'zh-Hans': '箴言 31:25',
      'zh-Hant': '箴言 31:25',
      es: 'Proverbios 31:25',
      pt: 'Provérbios 31:25',
      de: 'Sprüche 31,25',
      fr: 'Proverbes 31:25',
    },
    text: {
      en: 'Strength and honour are her clothing; and she shall rejoice in time to come.',
      'zh-Hans': '能力和威仪是她的衣服，她想到日后的景况就喜笑。',
      'zh-Hant': '能力和威儀是她的衣服，她想到日後的景況就喜笑。',
      es: 'Fortaleza y honor son su vestidura; y en el día postrero reirá.',
      pt: 'A força e a honra são seu vestido, e se alegrará com o dia futuro.',
      de: 'Ihr Schmuck ist, daß sie reinlich und fleißig ist, und wird hernach lachen.',
      fr: 'Elle est revêtue de force et de gloire, et elle se rit de l’avenir.',
    },
  },
  {
    id: '2-tim-1-7',
    theme: 'identity',
    ref: {
      en: '2 Timothy 1:7',
      'zh-Hans': '提摩太后书 1:7',
      'zh-Hant': '提摩太後書 1:7',
      es: '2 Timoteo 1:7',
      pt: '2 Timóteo 1:7',
      de: '2. Timotheus 1,7',
      fr: '2 Timothée 1:7',
    },
    text: {
      en: 'For God hath not given us the spirit of fear; but of power, and of love, and of a sound mind.',
      'zh-Hans': '因为神赐给我们，不是胆怯的心，乃是刚强、仁爱、谨守的心。',
      'zh-Hant': '因為神賜給我們，不是膽怯的心，乃是剛強、仁愛、謹守的心。',
      es: 'Porque no nos ha dado Dios el espíritu de temor, sino el de fortaleza, y de amor, y de templanza.',
      pt: 'Porque Deus não nos deu o espírito de temor, mas de fortaleza, e de amor, e de moderação.',
      de: 'Denn Gott hat uns nicht gegeben den Geist der Furcht, sondern der Kraft und der Liebe und der Zucht.',
      fr: 'Car ce n’est pas un esprit de timidité que Dieu nous a donné, mais un esprit de force, d’amour et de sagesse.',
    },
  },
  {
    id: 'jer-29-11',
    theme: 'hope',
    ref: {
      en: 'Jeremiah 29:11',
      'zh-Hans': '耶利米书 29:11',
      'zh-Hant': '耶利米書 29:11',
      es: 'Jeremías 29:11',
      pt: 'Jeremias 29:11',
      de: 'Jeremia 29,11',
      fr: 'Jérémie 29:11',
    },
    text: {
      en: 'For I know the thoughts that I think toward you, saith the LORD, thoughts of peace, and not of evil, to give you an expected end.',
      'zh-Hans': '耶和华说：我知道我向你们所怀的意念，是赐平安的意念，不是降灾祸的意念，要叫你们末后有指望。',
      'zh-Hant': '耶和華說：我知道我向你們所懷的意念，是賜平安的意念，不是降災禍的意念，要叫你們末後有指望。',
      es: 'Porque yo sé los pensamientos que tengo acerca de vosotros, dice Jehová, pensamientos de paz, y no de mal, para daros el fin que esperáis.',
      pt: 'Porque eu bem sei os pensamentos que tenho a vosso respeito, diz o Senhor; pensamentos de paz, e não de mal, para vos dar o fim que esperais.',
      de: 'Denn ich weiß wohl, was ich für Gedanken über euch habe, spricht der HERR: Gedanken des Friedens und nicht des Leides, daß ich euch gebe das Ende, des ihr wartet.',
      fr: 'Car je connais les projets que j’ai formés sur vous, dit l’Éternel, projets de paix et non de malheur, afin de vous donner un avenir et de l’espérance.',
    },
  },
  {
    id: 'rom-8-28',
    theme: 'hope',
    ref: {
      en: 'Romans 8:28',
      'zh-Hans': '罗马书 8:28',
      'zh-Hant': '羅馬書 8:28',
      es: 'Romanos 8:28',
      pt: 'Romanos 8:28',
      de: 'Römer 8,28',
      fr: 'Romains 8:28',
    },
    text: {
      en: 'And we know that all things work together for good to them that love God, to them who are the called according to his purpose.',
      'zh-Hans': '我们晓得万事都互相效力，叫爱神的人得益处，就是按他旨意被召的人。',
      'zh-Hant': '我們曉得萬事都互相效力，叫愛神的人得益處，就是按他旨意被召的人。',
      es: 'Y sabemos que a los que a Dios aman, todas las cosas les ayudan a bien, es a saber, a los que conforme al propósito son llamados.',
      pt: 'E sabemos que todas as coisas contribuem juntamente para o bem daqueles que amam a Deus, daqueles que são chamados segundo o seu propósito.',
      de: 'Wir wissen aber, daß denen, die Gott lieben, alle Dinge zum Besten dienen, denen, die nach dem Vorsatz berufen sind.',
      fr: 'Nous savons, du reste, que toutes choses concourent au bien de ceux qui aiment Dieu, de ceux qui sont appelés selon son dessein.',
    },
  },
  {
    id: 'prov-3-5-6',
    theme: 'hope',
    ref: {
      en: 'Proverbs 3:5-6',
      'zh-Hans': '箴言 3:5-6',
      'zh-Hant': '箴言 3:5-6',
      es: 'Proverbios 3:5-6',
      pt: 'Provérbios 3:5-6',
      de: 'Sprüche 3,5-6',
      fr: 'Proverbes 3:5-6',
    },
    text: {
      en: 'Trust in the LORD with all thine heart; and lean not unto thine own understanding. In all thy ways acknowledge him, and he shall direct thy paths.',
      'zh-Hans': '你要专心仰赖耶和华，不可倚靠自己的聪明，在你一切所行的事上都要认定他，他必指引你的路。',
      'zh-Hant': '你要專心仰賴耶和華，不可倚靠自己的聰明，在你一切所行的事上都要認定他，他必指引你的路。',
      es: 'Fíate de Jehová de todo tu corazón, y no estribes en tu prudencia. Reconócelo en todos tus caminos, y él enderezará tus veredas.',
      pt: 'Confia no Senhor de todo o teu coração, e não te estribes no teu próprio entendimento. Reconhece-o em todos os teus caminhos, e ele endireitará as tuas veredas.',
      de: 'Verlaß dich auf den HERRN von ganzem Herzen und verlaß dich nicht auf deinen Verstand; sondern gedenke an ihn in allen deinen Wegen, so wird er dich recht führen.',
      fr: 'Confie-toi en l’Éternel de tout ton cœur, et ne t’appuie pas sur ta sagesse; reconnais-le dans toutes tes voies, et il aplanira tes sentiers.',
    },
  },
];

export function memoryVerseForLang(entry: MemoryVerseEntry, lang: UILanguageCode): { id: string; theme: MemoryThemeId; ref: string; text: string } {
  return {
    id: entry.id,
    theme: entry.theme,
    ref: entry.ref[lang] ?? entry.ref.en,
    text: entry.text[lang] ?? entry.text.en,
  };
}
