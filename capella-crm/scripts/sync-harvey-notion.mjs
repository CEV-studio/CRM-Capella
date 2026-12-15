import { fileURLToPath, pathToFileURL } from "node:url";
import { setTimeout as wait } from "node:timers/promises";
import { activeDocuments, publishIndex } from "./index-harvey.mjs";
import { notionDocuments } from "./harvey-notion-documents.mjs";

const root = "4309137c-d101-81c7-9807-c8b49517d3c2";
const output = fileURLToPath(new URL("../.harvey/index.json", import.meta.url));
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const textTypes = new Set([
  "paragraph", "heading_1", "heading_2", "heading_3", "bulleted_list_item",
  "numbered_list_item", "to_do", "toggle", "quote", "callout", "code",
]);
const containers = new Set(["column_list", "column", "table", "table_row", "child_page"]);
const omit = new Set([
  "image", "file", "pdf", "video", "audio", "embed", "bookmark", "link_preview",
  "link_to_page", "breadcrumb", "table_of_contents", "divider", "equation",
  "child_database", "meeting_notes", "unsupported",
]);

function check(condition) {
  if (!condition) throw Error("Lecture Notion incomplète");
}

// https://developers.notion.com/reference/get-block-children
async function getChildren(id, cursor, token, request, sleep) {
  const url = new URL("https://api.notion.com/v1/blocks/" + id + "/children");
  url.searchParams.set("page_size", "100");
  if (cursor) url.searchParams.set("start_cursor", cursor);
  for (let attempt = 0; ; attempt++) {
    const response = await request(url, {
      method: "GET", redirect: "error", cache: "no-store",
      headers: { Authorization: "Bearer " + token, "Notion-Version": "2025-09-03" },
      signal: AbortSignal.timeout(30000),
    });
    if (response.status === 200) return response.json();
    await response.body?.cancel();
    check(attempt < 3 && [429, 500, 503, 529].includes(response.status));
    const retry = response.headers.get("retry-after");
    const seconds = retry && /^\d+$/.test(retry) ? Number(retry) : 2 ** attempt;
    check(seconds <= 180);
    await sleep(seconds * 1000);
  }
}

function readText(parts) {
  check(Array.isArray(parts));
  return parts.map(part => {
    check(typeof part.plain_text === "string");
    if (part.type === "mention") {
      // Ne pas importer de personnes, de titres de pages liées ni leurs cibles.
      if (part.mention?.type === "date") return part.mention.date.start;
      return part.mention?.type === "user" ? "\u0000" : "";
    }
    if (part.type !== "text" && part.type !== "equation") return "";
    return part.plain_text;
  }).join("").trim();
}

function blockText(block) {
  const value = block[block.type];
  if (textTypes.has(block.type)) return readText(value.rich_text);
  if (block.type === "child_page") {
    check(typeof value.title === "string");
    return value.title.trim();
  }
  if (block.type === "table_row") {
    check(Array.isArray(value.cells));
    return value.cells.map(readText).join(" | ");
  }
  return "";
}

async function readTree(token, request, sleep) {
  const visited = new Set([root]);
  async function children(id) {
    const result = [];
    const cursors = new Set();
    let cursor = null;
    do {
      const page = await getChildren(id, cursor, token, request, sleep);
      check(page.object === "list" && Array.isArray(page.results) && typeof page.has_more === "boolean");
      for (const block of page.results) {
        const parent = block.parent;
        check(block.object === "block" && uuid.test(block.id) && !visited.has(block.id) &&
          ["page_id", "block_id"].includes(parent?.type) && parent[parent.type] === id &&
          typeof block.has_children === "boolean" && typeof block.type === "string");
        visited.add(block.id);
        if (block.archived || block.in_trash || omit.has(block.type)) continue;
        // Seul le bloc synchronisé original peut avoir de vrais enfants locaux.
        if (block.type === "synced_block" && block.synced_block?.synced_from !== null) continue;
        check(textTypes.has(block.type) || containers.has(block.type) || block.type === "synced_block");
        check(typeof block.last_edited_time === "string" && Number.isFinite(Date.parse(block.last_edited_time)));
        const nested = block.has_children || block.type === "child_page" ? await children(block.id) : [];
        result.push({ type: block.type, text: blockText(block), edited: block.last_edited_time,
          pageId: block.type === "child_page" ? block.id : undefined, children: nested });
      }
      cursor = page.next_cursor;
      if (!page.has_more) {
        check(cursor === null);
        break;
      }
      check(typeof cursor === "string" && cursor.length > 0 && !cursors.has(cursor));
      cursors.add(cursor);
    } while (cursor);
    return result;
  }
  return children(root);
}

export async function syncNotion({ token, index = output, request = fetch, sleep = wait, audit = false }) {
  check(typeof token === "string" && token.trim() && !/\s/.test(token));
  const tree = await readTree(token, request, sleep);
  const { documents, excluded, reasons } = notionDocuments(tree, root);
  if (audit) {
    const indexed = activeDocuments(documents).length;
    const replaced = documents.length - indexed;
    if (replaced) reasons["Fiche remplacée"] = replaced;
    return { indexed, excluded: excluded + replaced, reasons };
  }
  const active = await publishIndex(index, documents, "notion");
  return { indexed: active.length, excluded: excluded + documents.length - active.length };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const audit = process.argv.includes("--audit");
    const { indexed, excluded, reasons } = await syncNotion({ token: process.env.HARVEY_NOTION_TOKEN, audit });
    if (audit) {
      console.log("Fiches admissibles : %d\nFiches exclues : %d", indexed, excluded);
      for (const [label, count] of Object.entries(reasons)) console.log("%s : %d", label, count);
    } else console.log("Fiches indexées : %d\nFiches exclues : %d", indexed, excluded);
  } catch {
    // Les erreurs réseau peuvent contenir des URL, en-têtes ou corps de réponse.
    console.error("Synchronisation impossible. Index inchangé.");
    process.exitCode = 1;
  }
}
