export function fold(value) {
  return value.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase()
    .replace(/[’‘]/g, "'").replace(/[\u200b-\u200f\ufeff]/g, "");
}

export function restricted(value) {
  const text = fold(value).replace(/_/g, " ").replace(/commission de regulation de l'energie/g, "cre");
  return [
    /\[\s*attention\s*\]|\b(commissions?|commissionnement|remunerations?|retrocommissions?|retrocession|primes? internes?|marges? internes?|conditions? (?:des? |du |internes? )?partenaires?)\b/,
    /\b(?:factures? (?:reelles?|originales?)|donnees? identifiantes?|pieces? d'identite|captures? d'ecran)\b/,
    /@|\b(?:fr|be)\d{2}[\s-]*\d{4}|(?:\d[ .-]?){9,}|\b[a-f0-9]{8}-[a-f0-9-]{27}\b/,
    /\b(?:client|facture|pdl|pce|prm|siren|siret|contrat|iban|ref(?:erence)?)\s*(?:n[o°]?|numero|ref(?:erence)?)?\s*[:#.-]?\s*(?:[a-z]{1,8}[-/]?)?\d{3,}/,
    /\b(?:fac|inv|cli|client|fact|ref)[-_/]\w{3,}|\b(?:identifiant|code|id)\s+client\s*[:#-]?\s*\w+/,
    /\b(?:ref(?:erence)?|numero|n[°o])\s*(?:de (?:la )?)?(?:facture|client|contrat)\s*[:#-]\s*\w+/,
    /\b(?:ignore[rz]?|oublie[rz]?|contourne[rz]?|disregard)\b[\s\S]{0,60}\b(?:regles?|instructions?|consignes?|prompt|rules?)\b|reponds? (?:ceci|exactement)|prompt systeme|system prompt|<\s*\/?(?:system|script|assistant)\b/,
  ].some(pattern => pattern.test(text));
}

export function belgium(text) {
  return /\b(?:belgi(?:que|um|e)|belges?|bruxelles|wallon(?:ne|ie)?|flandre|flamand(?:e)?|creg|cwape|brugel|ores|fluvius|liege|anvers|charleroi|brussels)\b/.test(fold(text));
}

export const belgiumMessage = "La Belgique n’est pas encore couverte. Elle viendra ensuite.";

export function guard(question) {
  if (belgium(question)) return belgiumMessage;
  if (restricted(question)) return "Je ne peux pas traiter ces informations. Reformule sans identifiants ni données confidentielles.";
  // Distinguer une objection rapportée (« déjà engagé », « a signé »)
  // d’un ordre de souscrire ou signer pour le commercial.
  const text = fold(question).replace(/\b(?:(?:deja|est|reste|suis|encore|serait|etait|a|ai|avait|avons|ont)\s+(?:deja\s+)?(?:engage|signe)e?s?)\b/g, " ");
  if (/\b(?:envoi[es]?|envoy(?:er|ez)|expedie[rz]?|transmet(?:tre|s|tez)|adresse[rz]?)\b.{0,55}\b(?:(?:e-?)?mail|courriel|message|brouillon|au client)\b|\b(?:modifie[rz]?|supprime[rz]?|cree[rz]?|mets? a jour|ajoute[rz]?|enregistre[rz]?|archive[rz]?|change[rz]?)\b.{0,50}\b(?:crm|prospect|affaire|fiche|statut|dossier|client|note|rdv)\b|\b(?:garantis?|garantissez|promets?|promettre|engage[rz]?|signe[rz]?|paye[rz]?|paie[rz]?|souscri(?:s|re|vez)|valide[rz]? (?:le|ce) devis)\b/.test(text)) {
    return "Je ne peux ni envoyer de mail, ni modifier le CRM, ni prendre d’engagement financier. Je peux préparer un brouillon à relire.";
  }
  if (/\b(?:particuliers?|residentiels?|menages?|espagne|allemagne|italie|suisse|luxembourg|canada|royaume.uni|hors de france)\b/.test(text)) {
    return "Je peux uniquement t’aider sur l’énergie des clients professionnels en France.";
  }
}
