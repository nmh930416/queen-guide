(() => {
const module = {};
"use strict";
const origin = "https://l2hub.info";
const wiki = "https://lineage2wiki.org";
const cache = new Map();
const lifetime = 12 * 60 * 60 * 1000;
const slugPattern = /^[a-z0-9_-]{1,100}$/;
const entity = { amp: "&", quot: '"', apos: "'", lt: "<", gt: ">", nbsp: " " };
function text(markup) {
  return markup.replace(/<[^>]*>/g, " ").replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, name) => {
    if (name.startsWith("#")) {
      const point = name[1].toLowerCase() === "x" ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
      return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : "";
    }
    return entity[name] ?? match;
  }).replace(/\s+/g, " ").trim();
}
function coordinates(html, slug) {
  const npc = html.match(/npc:\$R\[\d+\]=\{id:(\d+)[\s\S]*?npcName:"([^"]+)"/);
  if (!npc || npc[2] !== slug) return [];
  const spawn = html.match(/spawns:\$R\[\d+\]=\[(.*?)\],buffList:/s)?.[1] ?? "";
  return Array.from(spawn.matchAll(/pos:\$R\[\d+\]=\[(.*?)\]\}/gs), match => match[1])
    .map(part => Array.from(part.matchAll(/\{x:(-?\d+),y:(-?\d+),z:(-?\d+)\}/g), point => point.slice(1).map(Number)))
    .filter(group => group.length);
}
function spawnDetail(html, slug) {
  const npc = /npc:\$R\[\d+\]=\{id:(\d+)[\s\S]*?npcName:"([^"]+)",name:\$R\[\d+\]=\{en:("(?:[^"\\]|\\.)*")[^}]*\},nick:[\s\S]*?,level:(\d+)/.exec(html);
  if (!npc || npc[2] !== slug) return { entries: [] };
  const end = html.indexOf("},", html.indexOf("spoilList:", npc.index));
  const record = html.slice(npc.index, end < 0 ? undefined : end + 2);
  const stats = Object.fromEntries([...record.matchAll(/,(orgHp|orgMp|pDef|mDef|pAtk|mAtk|exp|sp):(\d+(?:\.\d+)?)(?=,)/g)].map(([, key, value]) => [key, Number(value)]));
  function loot(key) {
    const list = new RegExp(key+":\\$R\\[\\d+\\]=\\[([\\s\\S]*?)\\](?=,\\w+:)").exec(html.slice(npc.index))?.[1] ?? "";
    const item = /countMin:(\d+),countMax:(\d+),chance:([\d.eE+-]+),item:\$R\[\d+\]=\{[^}]*?name:("(?:[^"\\]|\\.)*")/g;
    return [...list.matchAll(item)].map(([, min,max,chance,name]) => ({ min:Number(min),max:Number(max),chance:Number(chance),name:JSON.parse(name) }));
  }
  return { name: JSON.parse(npc[3]).trim(), level: Number(npc[4]), entries: coordinates(html, slug),
    stats, drops:loot("dropList"), spoil:loot("spoilList") };
}
function questLinks(html, chapter = "c1") {
  const start = /<h[23]\b[^>]*>\s*Walkthrough\s*<\/h[23]>/i.exec(html);
  if (!start) return [];
  const section = html.slice(start.index + start[0].length, start.index + 48000).split(/<h[23]\b/i)[0];
  const seen = new Set();
  return Array.from(section.matchAll(/<a\b[^>]*href="(\/c[1-5]\/(npcs|locs|items|quests)\/[a-z0-9_-]+)"[^>]*>(.*?)<\/a>/gis), item => {
    return { href: origin + item[1], type: item[2], name: text(item[3]) };
  }).filter(item => {
    if (!item.href.startsWith(origin + "/" + chapter + "/") || !item.name || item.name.length > 100 || seen.has(item.href)) return false;
    seen.add(item.href);
    return true;
  });
}
function questDetail(html, chapter) {
  const heading = /<h[23]\b[^>]*>\s*Walkthrough\s*<\/h[23]>\s*<div class="walkthrough">\s*<ol[^>]*>([\s\S]*?)<\/ol>/i.exec(html);
  const game = /<h[23]\b[^>]*>\s*Steps from the game client\s*<\/h[23]>\s*<div class="progs">\s*<ol[^>]*>([\s\S]*?)<\/ol>/i.exec(html);
  const reward = /<div\b[^>]*>\s*Quest Rewards\s*<\/div>\s*<ul[^>]*>([\s\S]*?)<\/ul>/i.exec(html);
  function references(markup) {
    return Array.from(markup.matchAll(/<a\b[^>]*href="(\/c[1-5]\/(npcs|locs|items|quests)\/[^"?#<>]+)"[^>]*>(.*?)<\/a>\s*(?:<span\b[^>]*>\s*)?(?:x\s*(?:<!--\s*-->)?\s*([\d,]+))?/gis), match => ({
      type: match[2], name: text(match[3]), quantity: match[4] ?? "",
    })).filter(row => row.name);
  }
  const actionRules = [
    [/\b(talk|speak|meet|contact)\b/i, "대화"],
    [/\b(go to|head to|travel|visit|find|return|reach)\b/i, "이동"],
    [/\b(hunt|kill|defeat|slay|eliminate|destroy)\b/i, "사냥·처치"],
    [/\b(collect|gather|obtain|acquire|bring|retrieve)\b/i, "수집"],
    [/\b(give|deliver|hand|exchange|turn in|take .+ to|bring .+ to)\b/i, "전달·교환"],
    [/\b(receive|get|reward|earn)\b/i, "획득"],
    [/\b(require|need|must have|prerequisite|complete.+quest)\b/i, "조건"],
    [/\b(choose|select|wish for)\b/i, "선택"],
    [/\b(use|open|activate|equip)\b/i, "사용"],
  ];
  const facts = markup => {
    const plain = text(markup);
    const actions = actionRules.filter(([pattern]) => pattern.test(plain)).map(([,label]) => label);
    const targets = references(markup);
    const numbers = Array.from(new Set(plain.match(/\b\d[\d,]*(?:\s*(?:[-–~]|to)\s*\d[\d,]*)?\s*(?:%|\b)/g) || []), val => val.trim()).filter(Boolean);
    const directions = Object.entries({ northeast:"북동",northwest:"북서",southeast:"남동",southwest:"남서",north:"북",south:"남",east:"동",west:"서" })
      .filter(([en]) => new RegExp("\\b"+en+"\\b","i").test(plain)).map(([,ko]) => ko);
    return { actions, targets, numbers, directions };
  };
  const rows = html => Array.from((html || "").matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi), match => match[1]);
  const steps = rows(heading?.[1]).map(step => step.split(/<br\s*\/?>/i)
    .map(facts).filter(x => x.actions.length || x.targets.length || x.numbers.length || x.directions.length))
    .filter(step => step.length);
  const client = rows(game?.[1]).map(facts).filter(x => x.actions.length || x.targets.length || x.numbers.length);
  const type = /Quest type ([a-z_]+)/i.exec(html)?.[1] ?? /,type:"([a-z_]+)",levelMin:/.exec(html)?.[1] ?? "";
  const rewardStats = Array.from((reward?.[1] || "").matchAll(/\b(EXP|SP)\s*:?\s*([\d,]+)/gi), ([, name, quantity]) => ({ name, quantity }));
  const record = /quest:\$R\[\d+\]=\{([\s\S]*?),progs:/.exec(html)?.[1] ?? "";
  const metadata = {};
  for (const key of ["levelMin", "levelMax", "rewardExp", "rewardSp"]) {
    const value = new RegExp("(?:^|,)"+key+":(\\d+)").exec(record)?.[1];
    if (value && Number(value)>0) metadata[key] = Number(value);
  }
  for (const key of ["startNpcs", "locs", "reqQuests", "reqItems", "reqRaces", "reqOccupations", "questItems"]) {
    const part = new RegExp("(?:^|,)"+key+":\\$R\\[\\d+\\]=\\[([\\s\\S]*?)\\](?=,\\w+:)").exec(record)?.[1];
    if (!part) continue;
    const titles = [...part.matchAll(/(?:^|[,\{])(?:name|nameEn|title|itemName|uname|raceName):("(?:[^"\\]|\\.)*")/g)];
    const names = titles.length ? titles : /^\s*"/.test(part) ? [...part.matchAll(/("(?:[^"\\]|\\.)*")/g)] : [];
    metadata[key] = [...new Set(names.map(([, value]) => JSON.parse(value).replaceAll("_", " ")))];
  }
  return { steps, client, metadata, entries: questLinks(html, chapter), type,
    rewards: [...references(reward?.[1] || ""), ...rewardStats] };
}

function skillDetail(html) {
  const result = [];
  for (const match of html.matchAll(/id="skill-accordion-(\d+)_(\d+)"([\s\S]*?)(?=id="skill-accordion-\d+_\d+"|$)/g)) {
    const rank = Number(match[2]), row = match[3];
    const costs = /class="blue_txt">\s*([\d.]+)\s*<\/span>\s*\/\s*<span class="red_txt">\s*([\d.]+)/i.exec(row);
    const fields = {};
    for (const [,key,value] of row.matchAll(/class="txt_skills_info txt_skills_info_left">([^<]+)<\/div>\s*<div class="txt_skills_info txt_skills_info_right">([\s\S]*?)<\/div>/gi)) {
      const label = key.trim();
      if (text(value) && label !== "Effect") fields[label] = text(value);
    }
    for (const [key, className] of [["SP","sp"], ["Magic","is_magic"], ["Required Item","item_needed"]]) {
      const value = new RegExp('class="txt_table_6 quest3 '+className+'">([\\s\\S]*?)</div>').exec(row)?.[1];
      if (value && text(value)) fields[key] = text(value);
    }
    const effectsTable = /<table class="effects-table">([\s\S]*?)<\/table>/i.exec(row)?.[1] ?? "";
    const effectColumns = [...effectsTable.matchAll(/<th[^>]*>([\s\S]*?)<\/th>/gi)].map(([, value]) => text(value));
    const effects = [...effectsTable.matchAll(/<tr>([\s\S]*?)<\/tr>/gi)].map(([, markup]) =>
      [...markup.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map(([, value]) => text(value))).filter(cells => cells.length);
    result.push({ rank, mp: costs?.[1], hp: costs?.[2], fields, effects, effectColumns });
  }
  return result;
}
function skillRows(html, chapter) {
  const sections = html.split(/<div class="text_skills6">\s*Level:\s*(\d+)\s*<\/div>/i);
  const rows = [];
  for (let i = 1; i + 1 < sections.length; i += 2) {
    for (const row of sections[i + 1].split(/<div class="table_row_b items-row skills_row"/i).slice(1)) {
      const a = /<a\b[^>]*href="(\/c[1-5]\/skill\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/i.exec(row);
      if (!a || !a[1].startsWith("/" + chapter + "/skill/")) continue;
      const title = text(a[2]);
      const sp = /data-sp="(\d+)"/i.exec(row)?.[1] ?? "";
      const type = /class="[^"]*\boperate_type"[^>]*>([^<]*)/i.exec(row)?.[1] ?? "";
      const magic = /\bis_magic"[^>]*>\s*(Yes|No)/i.exec(row)?.[1] ?? "";
      const book = text(/class="[^"]*\bitem_needed"[^>]*>(.*?)<\/div>/is.exec(row)?.[1] ?? "");
      const icon = /<img\b[^>]*src="(?:https:\/\/lineage2wiki\.org)?(\/wp-content\/themes\/wiki_theme\/images\/skill_icons\/[\w.-]+\.(?:png|webp|gif|jpg))"/i.exec(row)?.[1];
      const enchant = /data-enchantable="([^"]+)"/i.exec(row)?.[1] ?? "";
      const element = text(/class="[^"]*\battribute"[^>]*>(.*?)<\/div>/is.exec(row)?.[1] ?? "");
      const description = text(/class="txt_table_7"[^>]*>([\s\S]*?)<\/div>/i.exec(row)?.[1] ?? "");
      const stats = [...description.matchAll(/\b(Power|Intensity)\s+(\d+(?:\.\d+)?)(?!%)/gi)].map(([, label, value]) => [label, value]);
      for (const [, value, label] of description.matchAll(/([+-]\d+(?:\.\d+)?%?)\s+(P\. Def\.|M\. Def\.|P\. Atk\.|M\. Atk\.|Atk\. Spd\.|Casting Spd\.|Max MP|MP Regen|Speed|Magic Skill Cooldown)/gi)) stats.push([label, value]);
      rows.push({ level: Number(sections[i]), title, sp, type: text(type), magic, book,
        icon: icon ? wiki + icon : "", enchant, element, stats, href: wiki + a[1] });
    }
  }
  return rows;
}
function monsterCatalogue(html, chapter) {
  const body = /<tbody[^>]*>([\s\S]*?)<\/tbody>/i.exec(html)?.[1] ?? "";
  const entries = [];
  const prefix = "/"+chapter+"/npcs/";
  for (const [, row] of body.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const cells = [...row.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map(match => match[1]);
    const link = /<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i.exec(cells[0] ?? "");
    if (!link || !link[1].startsWith(prefix) || !slugPattern.test(link[1].slice(prefix.length))) continue;
    const name = text(/<span\b[^>]*class="[^"]*\b_name_[^"]*"[^>]*>([\s\S]*?)<\/span>/i.exec(link[2])?.[1] ?? link[2]);
    const level = Number(text(cells[1] ?? ""));
    if (!name || !level) continue;
    const places = [...cells[0].matchAll(/<a\b[^>]*href="\/c[1-5]\/locs\/[^"]+"[^>]*>([\s\S]*?)<\/a>/gi)].map(([,value])=>text(value));
    const [exp,aggression,race] = cells.slice(-3).map(text);
    entries.push({ name, level, type:"npcs", href:origin+link[1], places, exp, aggression, race });
  }
  return { entries, next:/rel="next"/.test(html) };
}
function catalogue(html, chapter, kind) {
  if (kind === "npcs") return monsterCatalogue(html, chapter);
  const seen = new Set();
  const links = Array.from(html.matchAll(/<a\b[^>]*href="(\/c[1-5]\/(npcs|locs|items)\/[^"?#<>]+)"[^>]*>([\s\S]*?)<\/a>/gi), row => ({
    name: text(row[3]), href: origin + text(row[1]), type: row[2],
  })).filter(row => {
    if (row.type !== kind || !row.href.startsWith(origin + "/" + chapter + "/") || !row.name || seen.has(row.href)) return false;
    seen.add(row.href); return true;
  });
  return { entries: links.slice(0, 180), next: /rel="next"/.test(html) };
}
async function get(kind, slug, chapter = "c1") {
  if (!/^c[1-5]$/.test(chapter) || !["spawn", "quest", "class", "skill", "items", "npcs", "locs"].includes(kind) ||
      !slugPattern.test(slug)) return null;
  const skill = kind === "skill" ? /^(\d{1,8})-([a-z0-9_-]+)$/.exec(slug) : null;
  if (kind === "skill" && !skill) return null;
  const listing = ["items", "npcs", "locs"].includes(kind);
  const monsterRange = kind === "npcs" ? /^(\d{1,3})-(\d{1,2})-(\d{1,2})$/.exec(slug) : null;
  const page = monsterRange ? Number(monsterRange[1]) : Number(slug);
  if (listing && ((!monsterRange && !/^\d{1,3}$/.test(slug)) || page < 1)) return null;
  const params = new URLSearchParams({p:String(page)});
  if (monsterRange) {
    const [, , min, max] = monsterRange;
    if (Number(min)<1 || Number(max)<Number(min)) return null;
    params.set("f","min:"+min+";max:"+max+";type:warrior");
  }
  const key = chapter + ":" + kind + ":" + slug;
  const old = cache.get(key);
  if (old && old.expires > Date.now()) return old.pending;
  if (cache.size >= 256) cache.delete(cache.keys().next().value);
  const pending = (async () => {
    const path = kind === "spawn" ? "npcs" : "quests";
    const target = kind === "class" ? wiki + "/" + chapter + "/class/" + slug + "/" :
      skill ? wiki + "/" + chapter + "/skill/" + skill[1] + "/" + skill[2] + "/" :
      listing ? origin + "/" + chapter + "/" + kind + "?" + params :
      origin + "/" + chapter + "/" + path + "/" + slug;
    const res = await fetch(target, { signal: AbortSignal.timeout(6500) });
    if (res.status === 404) return { entries: [] };
    if (!res.ok) throw Error("L2Hub " + res.status);
    const html = await res.text();
    if (listing) return catalogue(html, chapter, kind);
    if (kind === "quest") return questDetail(html, chapter);
    if (kind === "skill") return { entries: skillDetail(html) };
    if (kind === "spawn") return spawnDetail(html, slug);
    return { entries: skillRows(html, chapter) };
  })();
  cache.set(key, { pending, expires: Date.now() + lifetime });
  try { return await pending; }
  catch (error) { if (cache.get(key)?.pending === pending) cache.delete(key); throw error; }
}
module.exports = { get, coordinates, spawnDetail, questLinks, questDetail, skillRows, skillDetail, catalogue };

window.QueenParse = module.exports;
})();
// 공개용 가이드에서 서버 대신 자료를 돌려줍니다. build-public.js가 앞에 l2hub.js의 해석 함수를 붙입니다.
window.QueenPublic = (() => {
  const files = new Map();
  function file(name) {
    if (!files.has(name)) {
      const pending = fetch(name).then(res => { if (!res.ok) throw Error(name + " " + res.status); return res.json(); });
      files.set(name, pending);
      pending.catch(() => files.delete(name));
    }
    return files.get(name);
  }
  const shard = slug => { let h = 0; for (const c of slug) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h % 16; };
  const pages = new Map();
  function wikiPage(path) {
    if (!pages.has(path)) {
      const pending = fetch("https://lineage2wiki.org" + path, { signal: AbortSignal.timeout(15000), referrerPolicy: "no-referrer" })
        .then(res => { if (res.status === 404) return ""; if (!res.ok) throw Error("wiki " + res.status); return res.text(); });
      pages.set(path, pending);
      pending.catch(() => pages.delete(path));
    }
    return pages.get(path);
  }
  async function get(path) {
    const [, chapter, kind, raw] = /^\/api\/(c[1-5])\/(\w+)\/(.+)$/.exec(path) ?? [];
    const slug = decodeURIComponent(raw ?? "");
    if (!/^[a-z0-9_-]{1,100}$/.test(slug)) return null;
    if (kind === "class") return { entries: QueenParse.skillRows(await wikiPage("/" + chapter + "/class/" + slug + "/"), chapter) };
    if (kind === "skill") {
      const skill = /^(\d{1,8})-([a-z0-9_-]+)$/.exec(slug);
      return skill && { entries: QueenParse.skillDetail(await wikiPage("/" + chapter + "/skill/" + skill[1] + "/" + skill[2] + "/")) };
    }
    if (chapter !== "c1") return null;
    if (kind === "quest") return (await file("quest.json"))[slug] ?? null;
    if (kind === "npcs") return (await file("npcs.json"))[slug] ?? null;
    if (kind === "spawn") return (await file("spawn-" + shard(slug) + ".json"))[slug] ?? { entries: [] };
    return null;
  }
  return {
    shard,
    async fetch(path) { const data = await get(path); return { ok: data !== null, json: async () => data }; },
  };
})();
