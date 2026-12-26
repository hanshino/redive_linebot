import { flexAsset } from "../../util/flexAsset";
import { awning, card, heading, keyValue, note, panel, primaryButton } from "../../util/flexKit";
import type { FlexBubble, FlexNode } from "../common";
import { AWNING, STAGE } from "../common/theme";

interface JobIntro {
  name: string;
  image: string;
  story: string;
  /** What the test asks for */
  goal: string;
  style: string;
  skill: string;
  /** The postback action that starts the test */
  action: string;
}

const UNIT_ART = "https://pcredivewiki.tw/static/images/unit_big";

const JOBS: readonly JobIntro[] = [
  {
    name: "劍士",
    image: `${UNIT_ART}/unit_big_104761.jpg`,
    story:
      "你就是這次要轉職的冒險者嗎？好，考驗已經等待你多時。不要多話，展現給我看，看看你是否值得成為我們中的一員。",
    goal: "十次攻擊內擊倒指定敵人",
    style: "近戰",
    skill: "震地斬擊",
    action: "startSwordmanChangeJobMission",
  },
  {
    name: "法師",
    image: `${UNIT_ART}/unit_big_126531.jpg`,
    story:
      "你將面臨一項嚴峻的轉職任務。這不僅是技術的考驗，更是展現你與魔法之間深刻連結的契機。挑戰吧，讓法師之火在你的心靈中燃燒。",
    goal: "依序詠唱指定的魔法",
    style: "魔法攻擊",
    skill: "元素之力",
    action: "startMageChangeJobMission",
  },
  {
    name: "盜賊",
    image: `${UNIT_ART}/unit_big_104661.jpg`,
    story:
      "在陰影中學會生存的本領，年輕的盜賊。致命爆擊的奧秘並非只存在於武器之中，更源自於環境的細微變化。去吧，用你的觀察力引導致命一擊的誕生。",
    goal: "找出隱匿於暗影中的寶藏",
    style: "暗殺",
    skill: "致命一擊",
    action: "startThiefChangeJobMission",
  },
];

function postback(label: string, data: Readonly<Record<string, unknown>>): FlexNode {
  return { type: "postback", label, data: JSON.stringify(data) };
}

function jobCard({ name, image, story, goal, style, skill, action }: JobIntro): FlexBubble {
  return card({
    ground: "stage",
    title: `${name}轉職`,
    hero: { type: "image", url: image, size: "full", aspectMode: "cover", aspectRatio: "16:9" },
    body: [
      note(story, "stage", { color: STAGE.text }),
      panel(
        [
          keyValue("考驗", goal, "stage", { color: STAGE.accent, wrap: true }),
          keyValue("戰鬥方式", style, "stage"),
          keyValue("習得技能", skill, "stage"),
        ],
        "stage"
      ),
    ],
    actions: [primaryButton("開始挑戰", postback("開始挑戰", { action }))],
  });
}

export const changeJob: FlexNode = { type: "carousel", contents: JOBS.map(jobCard) };

export const swordmanMission: FlexBubble = card({
  ground: "stage",
  title: "劍士考驗",
  aside: "限時 10 分鐘",
  hero: {
    type: "image",
    url: flexAsset("missionSwordman.jpg"),
    size: "full",
    aspectMode: "cover",
    aspectRatio: "16:9",
  },
  body: [
    heading("寒風熊魔", "stage", { size: "md" }),
    keyValue("目標", "10 次攻擊內討伐", "stage"),
    keyValue("HP", "???? / ????", "stage"),
  ],
  actions: [primaryButton("攻擊", postback("攻擊", { action: "swordmanChangeJobMission" }))],
});

/** The test title over a picture whose hot spots are placed by percentage of the body. */
function pictureMission(title: string, contents: FlexNode[], paddingAll: string): FlexBubble {
  return {
    type: "bubble",
    header: awning([{ type: "text", text: title, size: "lg", weight: "bold", color: AWNING.text }]),
    body: {
      type: "box",
      layout: "vertical",
      contents,
      paddingAll,
      backgroundColor: STAGE.bg,
    },
  };
}

/** An element on its ring of the magic circle: a 60px disc on a 300px wide card. */
function element(
  image: string,
  label: string,
  name: string,
  offsets: Readonly<Record<string, string>>
): FlexNode {
  return {
    type: "box",
    layout: "vertical",
    contents: [{ type: "image", url: flexAsset(image), size: "full" }],
    width: "60px",
    height: "60px",
    cornerRadius: "30px",
    position: "absolute",
    ...offsets,
    action: postback(label, { action: "mageChangeJobMission", element: name }),
  };
}

export const mageMission: FlexBubble = pictureMission(
  "法師考驗",
  [
    { type: "image", url: flexAsset("missionMage.png"), size: "full" },
    element("elementFire.png", "火屬性", "fire", { offsetStart: "40%", offsetTop: "11%" }),
    element("elementWater.png", "水屬性", "water", { offsetStart: "12%", offsetTop: "40%" }),
    element("elementWind.png", "風屬性", "wind", { offsetEnd: "11%", offsetTop: "40%" }),
    element("elementEarth.png", "土屬性", "earth", { offsetBottom: "11%", offsetStart: "40%" }),
  ],
  "20px"
);

function hidingPlace(id: number, area: Readonly<Record<string, string>>): FlexNode {
  return {
    type: "box",
    layout: "vertical",
    contents: [],
    position: "absolute",
    ...area,
    action: postback("搜尋", { action: "thiefChangeJobMission", id }),
  };
}

export const thiefMission: FlexBubble = pictureMission(
  "盜賊考驗",
  [
    { type: "image", url: flexAsset("missionThief.jpg"), size: "full" },
    hidingPlace(1, { width: "60px", height: "30px", offsetTop: "58%" }),
    hidingPlace(2, { width: "45px", height: "30px", offsetTop: "45%", offsetStart: "45%" }),
    hidingPlace(3, { width: "60px", height: "20px", offsetTop: "60%", offsetEnd: "0%" }),
  ],
  "none"
);
