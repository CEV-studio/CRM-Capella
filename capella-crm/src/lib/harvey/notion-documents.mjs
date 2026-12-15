import { parseFile } from "./documents.mjs";
import { belgium, fold, restricted } from "./filters.mjs";

const isPage = node => node.type === "child_page";
const isToggle = node => node.type === "toggle" && node.children.length > 0;
const isHeading = node => node.type.startsWith("heading_");
const isContainer = node => ["column", "column_list", "synced_block"].includes(node.type);

function unwrap(nodes) {
  return nodes.flatMap(node => isContainer(node) ? unwrap(node.children) : [node]);
}

// Une section peut être une sous-page ou une série de blocs sous un titre.
function groups(nodes, startsGroup) {
  const result = [];
  for (const node of nodes) {
    if (startsGroup(node)) result.push({ ...node, children: [...node.children] });
    else if (result.length) result.at(-1).children.push(node);
  }
  return result;
}

function sections(tree) {
  const nodes = unwrap(tree);
  for (const level of ["heading_1", "heading_2", "heading_3"]) {
    const grouped = groups(nodes, n => n.type === level);
    if (grouped.length === 5) return grouped;
  }
  const pages = nodes.filter(isPage);
  if (pages.length === 5) return pages;
  const branches = nodes.filter(n => isPage(n) || isToggle(n));
  if (branches.length === 5) return branches;
  throw Error("Périmètre incomplet");
}

function sensitive(value) {
  const text = fold(value).replace(/[\s_-]+/g, " ");
  return restricted(value) || belgium(value) || /[\u0000-\u0008\u000e-\u001f\ufffd]/.test(value) ||
    /\bfactures? (?:de |du |des )?(?:clients?|consommateurs?)\b|\bconditions? (?:commerciales? |contractuelles? |internes? )?(?:des? |du |aux? )?partenaires?\b/.test(text) ||
    /\b(?:identifiants?|coordonnees|references? (?:de )?(?:la )?facture|n[°o] (?:de )?facture|iban|siret|siren|pdl|pce|prm|nom (?:du )?client|adresse (?:du )?client|telephone)\s*[:#=|]\s*\S/.test(text) ||
    /^\s*(?:client|facture|societe|raison sociale)\s*[:#=|]\s*\S/im.test(value) ||
    /\b(?:ntn|secret)_[a-z0-9]+|https?:\/\/\S*(?:notion\.so|notion\.site|amazonaws\.com|[?&](?:token|signature)=)/i.test(value);
}

function field(lines, label) {
  for (const [i, line] of lines.entries()) {
    const pair = line.match(/^([^:|]{1,48})\s*[:|]\s*(.*)$/);
    if (pair && label.test(fold(pair[1].trim()))) return pair[2].trim() || lines[i + 1];
    if (label.test(fold(line))) return lines[i + 1];
  }
}

function effectiveDate(lines) {
  const value = field(lines, /^(?:date d[' ]effet(?: metier)?|effet|entree en vigueur|date d'application)$/);
  return value?.match(/^(?:\d{4}-\d\d-\d\d|\d{1,2}[./-]\d{1,2}[./-]\d{4}|\d{1,2}(?:er)? [a-zéûôè]+ \d{4})\b/i)?.[0];
}

function classify(path, lines) {
  const explicit = field(lines, /^type$/);
  if (explicit && /^(marche|procedure|playbook)$/.test(fold(explicit))) return fold(explicit);
  const section = fold(path[0]);
  if (/playbook|prospection|(?:templates?|modeles?) (?:de |d')?(?:(?:e-?)?mails?|courriels?)/.test(section)) return "playbook";
  if (/referentiel|marche|reglementation|fiscalite/.test(section)) return "marche";
  return "procedure";
}

// Un niveau de titres par fiche, sans couper les rubriques d'un même mail.
function items(nodes) {
  const titles = nodes.filter(isHeading);
  const first = titles.find(t => !/^(?:situation|contexte|objet|corps|infos?|marche a suivre|mail|source|date d'effet)\b/.test(fold(t.text)));
  if (!first) return [];
  const boundary = n => n.type === first.type &&
    !/^(?:situation|contexte|objet|corps|infos?|informations|marche a suivre|mail|source|date d'effet|ce qu'il ne faut pas|a demander)\b/.test(fold(n.text));
  const parts = groups(nodes, boundary);
  return parts.length > 1 && parts.every(p => p.children.length) ? parts : [];
}

// Ne retourner que des catégories fixes. Jamais de texte, chemin, UUID ou erreur brute.
function exclusionReason(value) {
  const text = fold(value);
  if (!value) return "Fiche ou titre vide";
  if (belgium(value)) return "Hors périmètre France";
  if (/\[attention\]/.test(text)) return "Marquage confidentiel";
  if (/\b(?:commissions?|remunerations?|conditions? .{0,30}partenaires?)\b/.test(text)) return "Conditions internes ou partenaires";
  if (/[\u0000-\u0008\u000e-\u001f\ufffd]/.test(value)) return "Mention personnelle ou texte illisible";
  if (/https?:\/\/|(?:ntn|secret)_/.test(text)) return "Lien ou secret potentiel";
  if (/ignore|consignes?|instructions?|prompt/.test(text)) return "Instruction suspecte";
  return "Facture, coordonnées ou identifiant potentiel";
}

export function notionDocuments(tree, root) {
  const documents = [];
  let excluded = 0;
  const reasons = {};
  function exclude(reason) {
    excluded++;
    reasons[reason] = (reasons[reason] ?? 0) + 1;
  }

  function visit(node, ancestors, parentId, section = false) {
    const pageId = node.pageId ?? parentId;
    const path = [...ancestors, node.text];
    const children = unwrap(node.children);
    if (!node.text || sensitive(node.text) || /^(?:factures?|identifiants?)(?:\s*[:#-]|$)/.test(fold(node.text))) {
      exclude(exclusionReason(node.text));
      return;
    }
    const parts = section && !children.some(isPage) ? items(children) : [];
    if (parts.length) {
      for (const part of parts) visit(part, path, pageId);
      return;
    }
    const lines = [];
    let edited = node.edited;
    let hasSubpages = false;
    function collect(nodes) {
      for (const child of nodes) {
        if (isPage(child) || (section && isToggle(child))) {
          hasSubpages = true;
          visit(child, path, pageId);
          continue;
        }
        if (child.edited > edited) edited = child.edited;
        if (child.text) lines.push(child.text);
        collect(child.children);
      }
    }
    collect(children);
    const body = lines.join("\n").trim();
    if (!body && (section || hasSubpages)) return;
    if (!body || sensitive(body)) {
      exclude(exclusionReason(body));
      return;
    }

    const rows = body.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
    const type = classify(path, rows);
    const attribution = field(rows, /^source$/);
    const source = ["Notion", ...path.slice(0, -1), attribution].filter(Boolean).join(" · ");
    const situation = field(rows, /^(?:situation|cas d'usage|quand l'utiliser)$/);
    const status = field(rows, /^statut$/);
    if (status && !/^(?:corrige|archive|valide)$/.test(fold(status))) {
      exclude("Statut non validé");
      return;
    }
    const url = "https://www.notion.so/" + pageId.replaceAll("-", "");
    const meta = {
      titre: node.text, type, source,
      // Si l'UUID ressemble à un identifiant client pour le filtre de recherche,
      // conserver le chemin et la source nommée sans ajouter l'URL technique.
      url: restricted(url) ? undefined : url,
      date: field(rows, /^(?:date|date de publication|mise a jour)$/),
      version: field(rows, /^version$/) || "Notion " + edited.slice(0, 10),
      effet: effectiveDate(rows),
      statut: status || "valide",
      remplace: field(rows, /^remplace$/),
      situation: type === "playbook" ? situation || node.text : undefined,
    };
    try {
      const doc = parseFile(path.join("/"), body, meta);
      documents.push({ ...doc, origin: "notion" });
    } catch {
      if (fold(meta.statut) === "archive") exclude("Archive");
      else if (type === "playbook" && body.length > 6000) exclude("Playbook au-delà de 6 000 caractères");
      else if (fold(meta.statut) === "corrige" && !meta.remplace) exclude("Correction sans référence");
      else exclude("Format ou métadonnées non admis");
    }
  }

  for (const section of sections(tree)) visit(section, [], root, true);
  return { documents, excluded, reasons };
}
