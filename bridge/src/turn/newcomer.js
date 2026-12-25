// What somebody asks in their first minutes with the watch: "听得到吗", "怎么加项目", "你会录音吗", "how do I set up Wi-Fi". Claude does not know walkie, so
// walkie answers. Every answer is one that docs/guide.md also gives. "界面换成英文" is done at once.
import { strings } from '../i18n.js';

const T = strings({
  hello: [(project) => `听得到。现在在 ${project}。按住正面键说要做什么，会交给 Claude；想知道还能说什么，就说“能说什么”。`, (project) => `I hear you. You are in ${project}. Hold the front key and say what to do, and it goes to Claude. Say “what can I say” for the rest.`],
  who: ['我是 walkie，负责听和说。真正写代码的是这台电脑上的 Claude Code。', 'I am walkie: I listen and I speak. The one who writes code is Claude Code on this PC.'],
  project: ['在电脑上打开 walkie 的页面，“项目”那一页有“加一个项目”，填文件夹的路径。也可以在终端运行 walkie projects add，后面写文件夹。', 'On the PC open the walkie page: under Projects there is “Add a project”, which wants the path of the folder. In a terminal, walkie projects add and the folder does the same.'],
  wifi: ['先插着线，在电脑页面的设置里找“不插线时用的网络”，填 Wi-Fi 的名字和密码，手表就会记住。拔了线用，还要有中继。', 'With the cable in, open the settings of the page on the PC, find the network to use without the cable, and give the name and password of your Wi-Fi. The watch keeps them. To use it without the cable you need a relay as well.'],
  approve: ['按一下正面键是允许，红色的要按两下。按侧面键是拒绝，按住正面键说话是拒绝并说明原因。只有按键算数，嘴上说允许不会放行。', 'Press the front key to allow, twice when it is red. The side key refuses, and holding the front key refuses with the reason you say. Only the key counts: saying yes allows nothing.'],
  recording: [(days) => `只有按住正面键的时候才录音。录音交给 OpenAI 或 Gemini 认成文字，这台电脑上不存录音。认出来的话和回答${days ? `在这台电脑上留 ${days} 天` : '只放在内存里'}。`, (days) => `Only while you hold the front key. The recording goes to OpenAI or Gemini to be written down, and no recording is stored on this PC. The words and the answers ${days ? `are kept on this PC for ${plural(days)}` : 'stay in memory only'}.`],
  cost: ['Claude 用的是电脑上 Claude Code 自己的账号。听写和朗读用你填的 OpenAI 或 Gemini 的 key，按用量收费；朗读可以在页面设置里改用电脑自带的声音，那个不花钱。', 'Claude runs on the account of Claude Code on this PC. Listening and reading aloud use your own OpenAI or Gemini key, which is billed by use. In the page settings you can have the computer’s own voice read, which is free.'],
  pair: ['插着线，在电脑上先关掉 walkie，再运行 walkie pair，然后在手表上按正面键同意。以后两边传的内容都加密，手表只认这台电脑。', 'With the cable in, close walkie on the PC, run walkie pair, and press the front key on the watch to agree. From then on all that passes between them is encrypted, and the watch knows only this PC.'],
  outside: ['不插线用都要经过中继，在家也一样。中继是一台在网上的小服务器，由你自己来架，只能看到加密后的内容，步骤写在 docs 文件夹的 relay.md 里。没有中继就只能插着线用。', 'Without the cable it always goes through a relay, at home too: a small server on the internet that you run yourself and that sees only what is encrypted. The steps are in relay.md in the docs folder. Without one, the watch works on the cable only.'],
  phone: ['手机只能看，不能批准请求，批准只在手表上按键。在电脑页面的设置里可以打开手机这一项，也可以另外允许手机打字。手机要和电脑在同一个网络里。', 'A phone can only look. Requests are answered with the keys of the watch and nowhere else. The settings of the page on the PC open it to a phone in the same network, and typing on the phone is allowed there separately.'],
  offline: ['电脑要能上网，听写和 Claude 都在网上。手表连不上电脑的时候，还能看最近的回答、听到提醒、倒计时和录留言。', 'The PC needs the internet: speech recognition and Claude are both out there. When the watch cannot reach the PC, it still shows the last answers, rings for reminders, counts down and keeps a voice note.'],
  teach: ['说「以后我说上线，就是运行部署」，我就记住这个说法。名字总听错的话，说「记住 Vercel 这个词」。说「我教过你什么」可以看和忘掉。', 'Say “when I say ship it, it means run the deploy”, and I keep that saying. For a name I mishear, say “learn the word Vercel”. “What did I teach you” shows them, to use or to forget.'],
  data: [(days) => `都在这台电脑的 walkie 数据文件夹里。${days ? `说过的话和回答留 ${days} 天，然后自己删掉` : '说过的话和回答只放在内存里，关掉就没了'}。想现在清掉，在电脑页面的设置里有“清空历史”。`, (days) => `All in the walkie data folder on this PC. ${days ? `What was said and answered is kept for ${days} days and then deleted` : 'What was said and answered stays in memory and is gone when walkie ends'}. To clear it now, there is “Clear the history” in the settings of the page.`],
  upload: ['录音、认出来的话和要读出来的句子，会发给 OpenAI 或 Gemini。代码是 Claude Code 发给 Anthropic 的，和你在电脑上用它的时候一样。walkie 自己不上传代码，中继只能看到加密后的内容。', 'Your recordings, the words in them and the sentences to be read out go to OpenAI or Gemini. Code goes to Anthropic through Claude Code, as when you use it at the PC. walkie itself uploads no code, and a relay sees only what is encrypted.'],
  lost: ['在电脑上先关掉 walkie，再运行 walkie lost。这块手表的配对就作废了，捡到的人连不上这台电脑。手表还连得上的时候，上面的密钥和 Wi-Fi 密码也会擦掉。', 'On the PC, close walkie and run walkie lost. The pairing ends, and whoever has the watch cannot reach this PC. If the watch can still be reached, its key and the Wi-Fi passwords on it are erased, too.'],
  language: ['好，换成中文了。', 'OK, English it is.'],
  more: ['能说什么', 'What can I say'],
  keys: ['两个键怎么用', 'The two keys'],
});
const plural = (n) => `${n} day${n === 1 ? '' : 's'}`;

const ASKS = {
  hello: /^(?:你好|您好|哈喽|喂|喂喂|在吗|你在吗|(?:你)?(?:能)?听(?:得|的)?(?:到|见)吗|能听到(?:我)?(?:说话)?吗|hello|hi|hey|hello walkie|hi walkie|hey walkie|are you there|(?:can|do) you hear me|testing testing|testing 1 2 3|testing one two three)$/iu,
  who: /^(?:你是谁|你叫什么(?:名字)?|你是什么|who are you|what are you|what is your name|what's your name)$/iu,
  project: /^(?:怎么|如何|在哪(?:里)?)?(?:能|可以)?(?:加|添加|增加|新加)(?:一个|个)?(?:新)?项目$|^(?:how (?:do|can) i |where (?:do|can) i )?add (?:a |another )?(?:new )?project$/iu,
  wifi: /^(?:怎么|如何|在哪(?:里)?)(?:能|可以)?(?:连|连上|连接|设置|设|加|换)(?:一个|个)?(?:新的?)?\s*(?:wi-?fi|无线网?|网络)$|^(?:怎么)(?:不插线|无线)(?:用|使用)$|^how (?:do|can) i (?:set up|connect to|change|add|use) (?:the |a |my )?(?:wi-?fi|network)$|^how (?:do|can) i use (?:it|this|the watch) without (?:the|a) cable$/iu,
  approve: /^(?:怎么|如何)(?:批准|允许|同意|拒绝)(?:请求)?$|^how (?:do|can) i (?:approve|allow|refuse|deny|reject)(?: (?:it|something|a request|requests))?$/iu,
  recording: /^(?:你)?(?:会|在|有没有|是不是)?(?:一直)?(?:在)?(?:录音|偷听)吗?$|^(?:你)?(?:会|是)?一直(?:在)?听(?:着)?吗$|^(?:我的)?录音(?:会)?(?:存|放|保存)在哪(?:里|儿)?$|^谁能(?:看|听)到我说的(?:话)?$|^are you (?:always )?(?:recording|listening)(?: to me)?$|^(?:where are|do you keep|who hears|who can hear) my recordings$|^is (?:this|it) private$/iu,
  pair: /^(?:怎么|如何)(?:把)?(?:手表)?(?:和电脑|跟电脑|重新)?配对(?:手表)?$|^(?:重新)?配对手表$|^how (?:do|can) i pair (?:it|the watch|my watch)$|^pair the watch$/iu,
  outside: /^(?:出门(?:在外)?|在外面|出去(?:以后)?|不在家)(?:了)?(?:怎么|能|可以|还能)(?:用|连)(?:吗)?$|^(?:怎么|如何)在(?:外面|外头|户外)(?:用|连)$|^(?:怎么|如何)(?:设置|设|架|用)中继$|^(?:can|how (?:do|can)) i use (?:it|this|the watch|walkie) (?:outside|away from home|when i am out|on the go)$|^how do i (?:set up|use) (?:the|a) relay$/iu,
  phone: /^(?:(?:用)?手机(?:上)?(?:能|可以|能不能|可不可以)(?:批准|允许|同意|用|操作|打字)(?:请求)?(?:吗)?)$|^(?:can i (?:approve|allow|answer)(?: (?:it|requests|a request))? (?:from|on|with) (?:my|the|a) phone|can i use (?:my|a) phone(?: instead)?)$/iu,
  offline: /^(?:离线|没有网|没网|断网|不联网)(?:的时候|了|时)?(?:还)?(?:能|可以|能不能)(?:用|干什么|做什么)(?:吗)?$|^(?:does (?:it|this|walkie) work offline|can i use (?:it|this|walkie) offline|what works offline|does (?:it|this|walkie) need (?:the )?internet)$/iu,
  teach: /^(?:我)?(?:想|要)?(?:教你(?:一个|个|一句|点)?(?:词|话|说法|新词|东西)?|(?:怎么|如何)教你(?:一个|个)?(?:词|说法|新说法)?)$|^(?:let me teach you (?:something|a word|a saying)|how (?:do|can) i teach you(?: (?:something|a word|a saying))?|learn a (?:new )?word)$/iu,
  data: /^(?:我的)?(?:数据|历史|历史记录|对话|记录)(?:都)?(?:会)?(?:存|放|保存|留)在哪(?:里|儿)?$|^(?:我的)?(?:历史|历史记录|记录|对话|数据)(?:会)?(?:保存|存|留)(?:多久|多长时间|几天)$|^(?:怎么)?(?:删除|清空|清掉|删掉)(?:我的)?(?:历史|历史记录|记录)$|^(?:where is my (?:data|history)(?: (?:stored|kept))?|how long (?:is|do you keep) (?:my |the )?(?:history|data)(?: kept)?|(?:delete|clear|erase) (?:my |the )?history)$/iu,
  upload: /^(?:你)?(?:会)?(?:把)?(?:我的)?(?:代码|数据|文件)(?:会)?(?:被)?(?:上传|传出去|发出去|泄露)吗?$|^(?:你)?会上传(?:我的)?(?:代码|数据|文件|什么)吗?$|^(?:哪些|什么)(?:东西|数据|内容)?会(?:被)?(?:上传|发出去)$|^谁能看(?:到)?(?:我的)?(?:对话|代码|数据)$|^(?:do you |does (?:it|walkie) )?(?:upload|send|share) my (?:code|data|files)(?: anywhere)?$|^(?:what (?:data )?(?:do you|does walkie) (?:upload|send)|who can see my (?:code|data|conversations?)|is my (?:code|data) (?:private|safe))$/iu,
  lost: /^(?:(?:要是|如果|万一)?(?:我)?(?:的)?手表(?:弄)?丢了(?:怎么办|会怎样|会怎么样)?|(?:要是|如果|万一)?(?:我)?(?:把)?手表弄丢了(?:怎么办)?|手表被偷了(?:怎么办)?)$|^(?:what if i lose (?:the|my) watch|i(?: have|'ve)? lost (?:the|my) watch|(?:the|my) watch (?:is|was) (?:lost|stolen))$/iu,
  cost: /^(?:费用怎么算|怎么收费|(?:这个)?要(?:花)?钱吗|(?:用)?walkie\s*(?:要钱|收费)吗|does (?:this|walkie|it) cost (?:me )?(?:money|anything)|how is (?:this|walkie) (?:billed|paid for)|is walkie free)$/iu,
};
const LANGUAGE = [
  [/^(?:把)?(?:界面|手表|walkie|语言)(?:的语言)?(?:换|改|切换|切|变)(?:成|到|为)(?:英文|英语)(?:的|界面)?$|^(?:换|改|切换?)(?:成|到)(?:英文|英语)界面$|^(?:switch|change|set) (?:walkie|the watch|the language|the screen|language) to english$/iu, 'en'],
  [/^(?:把)?(?:界面|手表|walkie|语言)(?:的语言)?(?:换|改|切换|切|变)(?:成|到|为)中文(?:的|界面)?$|^(?:换|改|切换?)(?:成|到)中文界面$|^(?:switch|change|set) (?:walkie|the watch|the language|the screen|language) to chinese$/iu, 'zh'],
];

// {id} of an answer, {language}, or null.
export function readNewcomer(text) {
  const said = String(text ?? '').trim().replace(/[。.？?！!,，]+$/u, '').replace(/[,，]\s*/g, ' ');
  const language = LANGUAGE.find(([p]) => p.test(said))?.[1];
  if (language) return { language };
  const id = Object.keys(ASKS).find((k) => ASKS[k].test(said));
  return id ? { id } : null;
}

// {voice, page?} for `offer`. days: how long the history is kept. help(), keys(): open those lists.
export function answerNewcomer({ id, language }, { project, days, setLanguage, help, keys }) {
  if (language) {
    setLanguage(language);
    return { voice: T.language };
  }
  const voice = id === 'hello' ? T.hello(project) : id === 'recording' || id === 'data' ? T[id](days) : T[id];
  const rows = [{ label: T.more, run: help }, { label: T.keys, run: keys }];
  return id === 'hello' || id === 'who' ? { voice, page: () => ({ title: 'walkie', text: voice, items: rows }) } : { voice };
}
