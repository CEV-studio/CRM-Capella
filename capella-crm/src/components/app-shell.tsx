"use client";
import { permissionLabels, canAccessPath, homePath } from "@/lib/permissions";

import Link from "next/link";
import { NotificationBell } from "@/components/notification-bell";
import { usePathname,useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore, type FocusEvent as ReactFocusEvent, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent } from "react";
import { ChevronDown, ChevronRight, PanelLeftClose, PanelLeftOpen, LayoutGrid, LogOut, Menu } from "lucide-react";
import { CapellaStar } from "@/components/brand";
import { CRM_APPS, canSeeApp, type NavItem, type NavSection } from "@/lib/apps";
import type { Profile } from "@/lib/domain/database.types";

function actif(pathname: string, href: string) {
  const cleanHref = href.split("?")[0];
  const [currentPath,currentQuery=""]=pathname.split("?");
  const actual=new URLSearchParams(currentQuery),expected=new URLSearchParams(href.split("?")[1]||"");
  if([...expected].some(([key,value])=>actual.get(key)!==value))return false;
  if(href==="/belgique"&&actual.has("tab"))return false;
  pathname=currentPath;
  if(cleanHref==="/qualite"&&["/qualite/agents","/qualite/ventes"].some(route=>pathname===route||pathname.startsWith(`${route}/`)))return false;
  if (cleanHref === "/") return pathname === "/";
  return pathname === cleanHref || pathname.startsWith(`${cleanHref}/`);
}
function sectionActive(pathname: string, s: NavSection) {
  return s.items.some(item => actif(pathname, item.href));
}

// --- Décisions du menu Applications, isolées en fonctions pures ------------
// Les décisions de fermeture, d'armement et de restitution du focus sont
// extraites ici pour être vérifiées par `tests/apps-menu.mjs`, qui transpile ce
// bloc et appelle les fonctions réelles.
// `resolveAppsBlur` reçoit la cible de focus suivante (relatedTarget) et
// l'ensemble des nœuds du menu.
// - next === null : le focus ne va nulle part. C3 distingue deux causes :
//   * un mousedown interne récent au panneau (`internalPress`) => clic dans une
//     zone non focusable, on garde le menu ouvert et on ignore le blur ;
//   * aucune interaction interne => sortie réelle (Alt+Tab, clic sur un élément
//     au-dessus de l'overlay, chrome navigateur) => close-tab, avec restitution
//     du focus au déclencheur (voir shouldRestoreTriggerFocus).
// - next === trigger/overlay : ces éléments ont leur propre gestionnaire de
//   fermeture ; ne pas fermer ici (Safari peut émettre focusout après pointerup,
//   on ne dépend plus d'un booléen de pointeur).
// - next hors menu : sortie naturelle vers un autre élément focusable => close
//   sans vol de focus (le focus a déjà suivi son cours).
export type AppsBlurTargets = {
  menu: { contains(node: Node): boolean } | null;
  overlay: Node | null;
  trigger: Node | null;
};
export type AppsBlurState = { closing: boolean; hasVisibleApps: boolean; internalPress?: boolean };

// R2 — une pression interne n'est « récente » que pendant une courte fenêtre.
// Un booléen sans horodatage restait armé après un drag ou un relâchement hors
// panneau (focusout jamais émis) et faisait ignorer la sortie réelle suivante
// (Alt+Tab). On n'accepte donc qu'une pression de quelques centaines de ms.
export const INTERNAL_PRESS_WINDOW_MS = 400;
export function isInternalPressRecent(pressedAt: number | null, now: number): boolean {
  if (pressedAt === null) return false;
  const elapsed = now - pressedAt;
  return elapsed >= 0 && elapsed <= INTERNAL_PRESS_WINDOW_MS;
}

export function resolveAppsBlur(
  next: Node | null,
  targets: AppsBlurTargets,
  state: AppsBlurState,
): "ignore" | "close-tab" | "close-blur" {
  if (next && targets.menu?.contains(next)) return "ignore";
  if (state.closing) return "ignore";
  if (!state.hasVisibleApps) return "ignore";
  if (next === null) return state.internalPress ? "ignore" : "close-tab";
  if (next === targets.overlay) return "ignore";
  if (next === targets.trigger) return "ignore";
  return "close-blur";
}

// R1 — une cible est « interactive » (donc naturellement focusable) si elle
// correspond à ce sélecteur. Un mousedown sur une de ces cibles n'a pas besoin
// de recapture : le focus y va de lui-même (ou l'onClick ferme le menu).
export const MENU_INTERACTIVE_SELECTOR =
  "a[href],button,input,select,textarea,summary,[tabindex]:not([tabindex='-1'])";

// R1 — après un mousedown sur une zone NON focusable du panneau, le navigateur
// déplace le focus vers body : le menu reste ouvert mais hors focus, et le Tab
// suivant repart du début du document. On recapture le focus sur le premier
// lien uniquement dans ce cas (focus sorti ET cible non interactive), sans
// preventDefault afin de préserver la sélection de texte dans les zones libres.
export function shouldRecaptureMenuFocus(activeOutsideMenu: boolean, targetInteractive: boolean): boolean {
  return activeOutsideMenu && !targetInteractive;
}

// C1/R2 : n'armer la cible de navigation que pour un clic gauche sans
// modificateur. Ctrl/Cmd/Shift/Alt laissent la commande au navigateur et ne
// doivent pas provoquer un vol de focus différé. La garde sur event.button est
// retirée : React n'émet pas onClick pour le bouton milieu. L'armement ne
// conditionne que le transfert de focus — la fermeture reste inconditionnelle.
export function shouldArmLinkFocus(event: {
  metaKey?: boolean; ctrlKey?: boolean; shiftKey?: boolean; altKey?: boolean;
}): boolean {
  return !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
}

// C3/R6 : restitution du focus au déclencheur uniquement sur ces causes.
// "tab" ne couvre que la sortie réelle sans cible (Alt+Tab, chrome navigateur) ;
// une sortie naturelle vers un autre élément ("blur") ne doit pas voler le focus.
// R3 : le menu FERME sur perte de focus fenêtre (décision Lead, assumée), mais
// la restitution au déclencheur est conditionnée à document.hasFocus(). Quand la
// fenêtre n'a plus le focus (Alt+Tab, changement d'onglet), .focus() serait un
// no-op ou volerait le focus au retour : dans ce cas on ne restitue rien.
// C6 — `documentHasFocus` a un défaut `true` uniquement pour rester utilisable
// en test. Le SEUL site d'appel (effet de fermeture de AppShell) transmet
// toujours la valeur réelle `document.hasFocus()` : aucun chemin de fermeture
// (link/toggle/auto/escape/overlay/tab/blur) ne dépend implicitement du défaut.
export function shouldRestoreTriggerFocus(
  reason: string | null,
  focusWasInMenu: boolean,
  documentHasFocus = true,
): boolean {
  if (!documentHasFocus) return false;
  return reason === "escape" || reason === "overlay" || reason === "tab" || (reason === "auto" && focusWasInMenu);
}

// C5 : la purge de sécurité d'une cible de navigation non consommée ne doit
// jamais annuler une navigation lente mais légitime. Le délai est rallongé et
// la purge est en plus conditionnée à l'absence de navigation consommée.
export const LINK_FOCUS_PURGE_MS = 10_000;
export function shouldPurgeLinkTarget(armedAt: number, now: number, navigated: boolean): boolean {
  if (navigated) return false;
  return now - armedAt >= LINK_FOCUS_PURGE_MS;
}

// C1/R7 — prédicat de visibilité d'un titre de page, extrait de l'effet de
// navigation pour être exercé directement par `tests/apps-menu.mjs` (le test ne
// se contente plus d'un prédicat factice). Un h1 est écarté s'il est masqué :
//   * `aria-hidden="true"` ou `hidden` porté directement,
//   * un ancêtre `aria-hidden="true"` ou `hidden` (closest),
//   * aucun rectangle de layout (masquage CSS, display:none, etc.).
// C4 — limite assumée : un h1 présent mais non encore layouté (onglet replié,
// Suspense en attente) a `getClientRects()` vide et serait donc écarté. C'est
// pourquoi `data-page-title` reste le critère PRIORITAIRE dans pickPageTitle :
// la page marque explicitement son titre principal, le repli « premier h1
// visible » ne sert qu'aux pages historiques non migrées. La preuve sur une
// vraie page à onglets n'est pas reproductible hors navigateur (voir note de
// livraison).
export function isPageHeadingHidden(heading: HTMLElement): boolean {
  return (
    heading.getAttribute("aria-hidden") === "true" ||
    heading.hidden ||
    heading.closest('[aria-hidden="true"],[hidden]') !== null ||
    heading.getClientRects().length === 0
  );
}

// C6/R7 : choisit le titre de page à focaliser. On écarte les h1 secondaires ou
// masqués et on privilégie le titre explicitement marqué `data-page-title` par
// la page (contrat posé dans admin-home.tsx et app-launcher.tsx), avant de
// retomber sur le premier h1 visible.
// R7 — le prédicat isHidden de l'appelant est isPageHeadingHidden (ci-dessus).
// Contrainte documentée : une page ne doit exposer qu'un seul h1 (titre
// principal) ; en cas de doute `data-page-title` tranche. À défaut de titre, le
// repli final est le conteneur `[data-crm-main]` (ou `main`) rendu focusable.
export function pickPageTitle<T>(
  headings: readonly T[],
  isHidden: (heading: T) => boolean,
  isPrimary: (heading: T) => boolean = () => false,
): T | null {
  const visible = headings.filter((heading) => !isHidden(heading));
  return visible.find((heading) => isPrimary(heading)) ?? visible[0] ?? null;
}

const sidebarStorageKey = "capella-sidebar-collapsed";
let sidebarFallback = false;
function readSidebarCollapsed() {
  try { return window.localStorage.getItem(sidebarStorageKey) === "true"; }
  catch { return sidebarFallback; }
}
function subscribeSidebar(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener("capella-sidebar-change", callback);
  return () => { window.removeEventListener("storage", callback); window.removeEventListener("capella-sidebar-change", callback); };
}
function setSidebarCollapsed(value: boolean) {
  sidebarFallback = value;
  try { window.localStorage.setItem(sidebarStorageKey, String(value)); } catch { /* Browser storage may be unavailable. */ }
  window.dispatchEvent(new Event("capella-sidebar-change"));
}

export function AppShell({ profile, children }: { profile: Profile; children: React.ReactNode }) {
  const path=usePathname();
  const search=useSearchParams();
  const pathname=path+(search.size?"?"+search.toString():"");

  const [openSections, setOpenSections] = useState<Record<string, boolean>>({});
  const [appsOpen, setAppsOpen] = useState(false);
  const mobileNavRef = useRef<HTMLDetailsElement>(null);
  const appsButtonRef = useRef<HTMLButtonElement>(null);
  const appsMenuRef = useRef<HTMLDivElement>(null);
  const appsOverlayRef = useRef<HTMLButtonElement>(null);
  const firstAppLinkRef = useRef<HTMLAnchorElement>(null);
  const appsWasOpenRef = useRef(false);
  // R3 — état d'ouverture courant, lisible dans les gestionnaires sans dépendre
  // de la fermeture de rendu (Safari peut réordonner focusout/pointerup/click).
  const appsOpenRef = useRef(false);
  // R2 — minuterie qui purge une cible de navigation non consommée.
  const linkPurgeRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // C6 — garde de fermeture : dès qu'une fermeture est demandée, le focusout
  // provoqué par le démontage du panneau ne doit pas réécrire la raison.
  const closingRef = useRef(false);
  // C6 — le menu a-t-il déjà accueilli le focus ? Suivi par onFocus du panneau :
  // sur fermeture automatique (droits), le panneau est démonté par le rendu avant
  // l'effet, donc la position du focus ne peut plus être lue dans le DOM.
  const menuHostedFocusRef = useRef(false);
  // C6 — au moment de la fermeture, mémorise si le focus était dans le menu
  // (nécessaire pour la restitution du focus sur closeApps('auto')).
  const focusWasInMenuRef = useRef(false);
  // C6 — cible de navigation : route dont le <main> doit recevoir le focus
  // après le rendu de la nouvelle page (fermeture par activation d'un lien).
  const linkTargetRef = useRef<string | null>(null);
  // C3/R2 — horodatage d'un mousedown interne récent au panneau : il distingue
  // un clic dans une zone non focusable (blur sans cible à ignorer) d'une vraie
  // sortie (Alt+Tab, chrome navigateur) qui doit fermer et restituer le focus.
  // R2 — on stocke un timestamp (et non un booléen) pour n'accepter qu'une
  // pression de quelques centaines de ms (voir isInternalPressRecent).
  const internalPressAtRef = useRef<number | null>(null);
  // C3 — la cause de fermeture distingue les cas : restitution du focus au
  // déclencheur pour Escape, clic overlay, sortie réelle sans cible ("tab") et
  // fermeture automatique. Une sortie naturelle vers un autre élément ("blur")
  // laisse le focus suivre son cours.
  const closeReasonRef = useRef<"escape" | "overlay" | "link" | "tab" | "blur" | "toggle" | "auto" | null>(null);
  const closeApps = (reason: "escape" | "overlay" | "link" | "tab" | "blur" | "toggle" | "auto") => {
    // R3 — test de l'état courant par ref : une fermeture déjà appliquée n'est
    // pas rejouée et ne peut pas être annulée par un gestionnaire tardif.
    if (!appsOpenRef.current) return;
    focusWasInMenuRef.current = menuHostedFocusRef.current || Boolean(appsMenuRef.current?.contains(document.activeElement));
    closingRef.current = true;
    closeReasonRef.current = reason;
    appsOpenRef.current = false;
    setAppsOpen(false);
  };
  const collapsed = useSyncExternalStore(subscribeSidebar, readSidebarCollapsed, () => false);
  const visible = (i: NavItem) => canAccessPath(profile,i.href.split('?')[0]) && (!i.needs||i.needs(profile));
  const currentApp = CRM_APPS.find(app => app.routes.some(r => path === r || path.startsWith(r + "/")));
  const visibleApps = CRM_APPS.filter((app) => canSeeApp(profile, app));
  const hasVisibleApps = Boolean(visibleApps.length);
  const launcherSection: NavSection = {
    titre: "Applications",
    href: "/",
    icon: LayoutGrid,
    items: visibleApps.map((app) => ({ href: app.href, label: app.label, icon: app.icon })),
  };
  const candidates: NavSection[] = currentApp ? currentApp.nav : [launcherSection];
  const seen=new Set<string>();
  const navigation=candidates.map(s=>({...s,items:s.items.filter(i=>{if(seen.has(i.href)||!visible(i))return false;seen.add(i.href);return true;})}));
  const sections = navigation.filter(s => s.items.some(visible));
  const currentItem = sections.flatMap((section) => section.items)
    .filter((item) => actif(pathname, item.href))
    .sort((a, b) => b.href.length - a.href.length)[0];
  const initials = profile.full_name.trim().split(/\s+/).slice(0, 2).map((part) => part[0] ?? "").join("").toUpperCase();
  const CurrentAppIcon = currentApp?.icon ?? LayoutGrid;
  const toggle = (title: string, defaultOpen: boolean) => setOpenSections(current => ({ ...current, [title]: !(current[title] ?? defaultOpen) }));

  useEffect(() => {
    appsOpenRef.current = appsOpen;
    if (appsOpen) {
      // C6 — à l'ouverture, aucune raison de fermeture périmée (ni cible de
      // navigation en attente) ne doit être relue. Remise à zéro explicite.
      closeReasonRef.current = null;
      linkTargetRef.current = null;
      focusWasInMenuRef.current = false;
      menuHostedFocusRef.current = false;
      closingRef.current = false;
      internalPressAtRef.current = null;
      appsWasOpenRef.current = true;
      return;
    }
    // C3/C6 — restitution du focus au déclencheur pour Escape, clic overlay et
    // fermeture automatique (droits) SI le focus était dans le menu au moment du
    // démontage. Sur activation d'un lien, le focus est transféré au <main> de la
    // nouvelle page ; sur sortie Tab (focusout), il a déjà été déplacé.
    const reason = closeReasonRef.current;
    closeReasonRef.current = null;
    const wasOpen = appsWasOpenRef.current;
    const focusWasInMenu = focusWasInMenuRef.current;
    appsWasOpenRef.current = false;
    focusWasInMenuRef.current = false;
    if (wasOpen && shouldRestoreTriggerFocus(reason, focusWasInMenu, typeof document !== "undefined" && document.hasFocus())) {
      appsButtonRef.current?.focus();
    }
  }, [appsOpen]);

  // R2 — une pression interne n'est valable que brièvement : on remet
  // l'horodatage à zéro au relâchement du pointeur et à tout nouveau mousedown
  // capturé au niveau document (drag, relâchement hors panneau, ordre variable
  // des événements selon le navigateur). Le mousedown capture précède le
  // onMouseDown du panneau qui, lui, réarme l'horodatage.
  useEffect(() => {
    const reset = () => { internalPressAtRef.current = null; };
    document.addEventListener("pointerup", reset, true);
    document.addEventListener("mousedown", reset, true);
    return () => {
      document.removeEventListener("pointerup", reset, true);
      document.removeEventListener("mousedown", reset, true);
    };
  }, []);

  // R2 — purge de sécurité : une cible de navigation armée mais non consommée
  // (navigation annulée, interceptée, même route) ne doit pas rester en attente
  // et voler le focus plus tard.
  useEffect(() => () => {
    if (linkPurgeRef.current) clearTimeout(linkPurgeRef.current);
  }, []);

  useEffect(() => {
    // C6 — fermeture par lien : une fois la route cible rendue (ou si la cible
    // est déjà la route courante), le focus passe à la page.
    // R8 — c'est ICI que linkTargetRef est consommé : on le lit, on vérifie que
    // la route courante correspond, puis on le remet à null et on focalise le
    // titre de la page cible.
    if (appsOpen) return;
    const target = linkTargetRef.current;
    if (!target || path !== target) return;
    linkTargetRef.current = null;
    if (linkPurgeRef.current) { clearTimeout(linkPurgeRef.current); linkPurgeRef.current = null; }
    // R5 — contrat explicite : la page cible doit marquer son conteneur racine
    // avec `data-crm-main` (voir admin-home.tsx et app-launcher.tsx). On ne
    // dépend plus d'un `document.querySelector("main")` générique qui pourrait
    // viser un <main> englobant du shell. Repli sur `main` pour les pages
    // historiques non migrées, sans changer leur comportement.
    const main = document.querySelector<HTMLElement>("[data-crm-main]") ?? document.querySelector<HTMLElement>("main");
    if (!main) return;
    // R4 — on focalise le titre de page (<h1>) plutôt que le <main> : le lecteur
    // d'écran annonce alors le titre, et le repère clavier reste perceptible.
    // C6 — on écarte les h1 secondaires ou masqués (aria-hidden/hidden) pour ne
    // pas capter un titre qui n'est pas le titre principal de la page.
    // À défaut de titre, on retombe sur le conteneur rendu focusable.
    const headings = Array.from(main.querySelectorAll<HTMLElement>("h1"));
    let focusTarget: HTMLElement | null = pickPageTitle(
      headings,
      // R7 — prédicat partagé et exporté (isPageHeadingHidden) : le même code
      // est exercé par les tests, plus de prédicat recopié en ligne.
      isPageHeadingHidden,
      (heading) => heading.hasAttribute("data-page-title"),
    );
    if (focusTarget) {
      if (!focusTarget.hasAttribute("tabindex")) focusTarget.setAttribute("tabindex", "-1");
    } else {
      focusTarget = main;
      if (!focusTarget.hasAttribute("tabindex")) focusTarget.setAttribute("tabindex", "-1");
    }
    focusTarget.focus();
  }, [appsOpen, path]);

  useEffect(() => {
    if (!appsOpen || !hasVisibleApps) return;
    firstAppLinkRef.current?.focus();
  }, [appsOpen, hasVisibleApps]);

  useEffect(() => {
    // C5 — le menu ne peut pas rester ouvert sans application visible.
    // Fermeture volontairement pilotée par un effet dédié (état dérivé d'un droit
    // qui peut changer en cours de session) ; le garde évite toute boucle.
    if (!hasVisibleApps) closeApps("auto");
  }, [hasVisibleApps]);

  // C6 — clavier scopé au menu (disclosure non modale, sans piège) : Escape referme.
  // La sortie Tab n'est plus interceptée : elle est détectée sur focusout du
  // conteneur, une fois le focus réellement déplacé (aucun preventDefault, aucun
  // vol de focus, aucun démontage avant le déplacement).
  const onAppsMenuKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    closeApps("escape");
  };

  // C6 — sortie naturelle : ferme uniquement si le focus quitte réellement le
  // sous-arbre du menu vers un élément extérieur. C3 : un relatedTarget null
  // (blur sans cible identifiée) est qualifié par un mousedown interne récent —
  // clic dans le padding non focusable (ignore) vs sortie réelle Alt+Tab/chrome
  // (close-tab, avec restitution du focus au déclencheur). R3 : le focusout vers
  // le déclencheur est toujours ignoré — son onClick bascule l'état courant.
  const onAppsMenuBlur = (event: ReactFocusEvent<HTMLDivElement>) => {
    const next = event.relatedTarget as Node | null;
    // R2 — on ne qualifie le blur sans cible que si la pression interne est
    // récente (fenêtre courte). Un horodatage périmé est ignoré => close-tab.
    const recentPress = isInternalPressRecent(internalPressAtRef.current, Date.now());
    const action = resolveAppsBlur(next, {
      menu: event.currentTarget,
      overlay: appsOverlayRef.current,
      trigger: appsButtonRef.current,
    }, { closing: closingRef.current, hasVisibleApps, internalPress: recentPress });
    internalPressAtRef.current = null;
    if (action === "close-tab") closeApps("tab");
    else if (action === "close-blur") closeApps("blur");
  };

  // R1 — mousedown interne : on horodate le geste (R2, lu par onAppsMenuBlur)
  // et, pour une cible NON focusable, on vérifie après le traitement par défaut
  // si le focus a quitté le panneau vers body. Si oui, on le replace sur le
  // premier lien afin que le Tab reprenne depuis le menu.
  // C7 — aucun changement de code ici : on laisse le comportement par défaut
  // intact (ni preventDefault ni autre neutralisation), ce qui préserve la
  // sélection de texte et l'autoscroll des zones libres du panneau.
  // C3 — toute pression interne (gauche, droit ou milieu) arme d'abord la
  // fenêtre R2 : un blur sans cible qui suit un clic droit/milieu dans le
  // panneau reste une pression interne récente et ne doit pas être pris pour
  // une sortie réelle. Seule la RECAPTURE de focus reste conditionnée au bouton
  // principal (event.button === 0), un clic droit/milieu ne déplaçant pas le
  // focus. C3/C5 — le focus est ensuite posé avec focus({ preventScroll: true })
  // pour ne pas faire défiler le panneau (recapture C3, valeur transmise C5).
  const onAppsMenuMouseDown = (event: ReactMouseEvent<HTMLDivElement>) => {
    // C3 — horodatage AVANT la garde bouton : la fenêtre R2 est armée pour
    // tous les boutons ; seule la suite (recapture) est réservée au bouton
    // principal.
    internalPressAtRef.current = Date.now();
    if (event.button !== 0) return;
    const target = event.target as Element | null;
    const targetInteractive = Boolean(target?.closest(MENU_INTERACTIVE_SELECTOR));
    if (targetInteractive) return;
    window.setTimeout(() => {
      if (!appsOpenRef.current) return;
      const menu = appsMenuRef.current;
      if (!menu) return;
      // C5 — on transmet la valeur réellement calculée (plus de `false` figé).
      if (shouldRecaptureMenuFocus(!menu.contains(document.activeElement), targetInteractive)) {
        firstAppLinkRef.current?.focus({ preventScroll: true });
      }
    }, 0);
  };

  return <div className="crm-shell flex min-h-screen bg-surface">
    <a href="#crm-content" className="crm-skip-link">Aller au contenu</a>
    <aside className={`crm-sidebar sticky top-0 hidden h-dvh shrink-0 flex-col md:flex ${collapsed ? "w-[68px]" : "w-[234px]"}`}>
      <div className={`crm-sidebar-brand flex min-h-16 items-center ${collapsed ? "flex-col justify-center gap-2 py-3" : "justify-between gap-2 px-4"}`}>
        <Link prefetch={false} href={homePath(profile)} className="flex min-w-0 items-center gap-2.5 rounded-lg text-navy-900" aria-label="Accueil Capella CRM">
          <CapellaStarWrap />
          {!collapsed && <span className="font-display text-[15px] font-semibold tracking-tight">Capella <span className="text-star-600">Atlas</span></span>}
        </Link>
        <button type="button" onClick={() => setSidebarCollapsed(!collapsed)} aria-label={collapsed ? "Agrandir le menu" : "Réduire le menu"} title={collapsed ? "Agrandir le menu" : "Réduire le menu"} aria-expanded={!collapsed} className="crm-sidebar-toggle rounded-lg p-2 focus-visible:outline-2 focus-visible:outline-star-400">
          {collapsed ? <PanelLeftOpen size={18}/> : <PanelLeftClose size={18}/>}
        </button>
      </div>
      <nav aria-label="Navigation principale" className={`scroll-slim flex-1 overflow-y-auto py-4 ${collapsed ? "space-y-1 px-2.5" : "space-y-4 px-3"}`}>
        {!collapsed && currentApp && (
          <div className="crm-sidebar-context flex items-center gap-2.5 rounded-lg p-2.5">
            <span className="crm-sidebar-context-icon flex h-7 w-7 shrink-0 items-center justify-center rounded-md"><CurrentAppIcon size={15} aria-hidden /></span>
            <span className="truncate text-sm font-semibold text-navy-900">{currentApp.label}</span>
          </div>
        )}
        {sections.map(s => {
          const items = s.items;
          const isActive = currentItem ? items.includes(currentItem) : sectionActive(pathname, s);
          const Icon = s.icon;
          if (collapsed) {
            return <div key={s.titre} className="space-y-1">
              {items.map((item) => (
                <Link prefetch={false} key={item.href} href={item.href} title={item.label} aria-label={item.label} aria-current={currentItem === item ? "page" : undefined} className="crm-nav-link flex h-10 w-full items-center justify-center rounded-lg">
                  <item.icon size={18} aria-hidden />
                </Link>
              ))}
            </div>;
          }
          const canCollapse = sections.length > 1 && items.length > 1;
          const isOpen = !canCollapse || (openSections[s.titre] ?? true);
          return <div key={s.titre}>
            {canCollapse ? (
              <button type="button" onClick={() => toggle(s.titre, true)} aria-expanded={isOpen} className="crm-nav-heading flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs font-semibold">
                <Icon size={14} aria-hidden /><span className="flex-1">{s.titre}</span>
                <ChevronDown size={13} className={isOpen ? "rotate-180" : undefined} aria-hidden />
                {isActive && !isOpen && <span className="sr-only">Section actuelle</span>}
              </button>
            ) : !currentApp && <p className="crm-nav-label px-2.5 pb-2 text-xs font-semibold">{s.titre}</p>}
            {isOpen && <ul className="space-y-0.5">
              {items.map((item) => (
                <li key={item.href}>
                  <Link prefetch={false} href={item.href} aria-current={currentItem === item ? "page" : undefined} className="crm-nav-link flex min-h-10 items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] leading-5">
                    <item.icon size={16} className="shrink-0" aria-hidden />
                    <span className="min-w-0">{item.label}</span>
                  </Link>
                </li>
              ))}
            </ul>}
          </div>;
        })}
      </nav>
      <div className={`crm-sidebar-footer flex items-center gap-2.5 px-3.5 py-3 ${collapsed ? "flex-col" : ""}`}>
        <div title={profile.full_name} aria-label={collapsed ? profile.full_name : undefined} aria-hidden={collapsed ? undefined : true} className="crm-sidebar-avatar flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold">{initials}</div>
        {!collapsed && <div className="min-w-0 flex-1">
          <div className="truncate text-[13px] font-semibold text-navy-900">{profile.full_name}</div>
          <div className="crm-nav-label truncate text-[11px]" title={permissionLabels(profile)}>{permissionLabels(profile)}</div>
        </div>}
        <Link prefetch={false} href="/deconnexion" className="crm-sidebar-toggle rounded-lg p-2" aria-label="Se déconnecter" title="Se déconnecter"><LogOut size={16} aria-hidden /></Link>
      </div>
    </aside>

    <div className="min-w-0 flex-1">
      <header className="crm-workspace-bar flex min-h-16 items-center justify-between gap-2 px-4 py-2 sm:px-6 lg:px-7">
        <nav aria-label="Fil d’Ariane" className="flex min-w-0 items-center gap-2 text-[13px]">
          <Link prefetch={false} href={homePath(profile)} className="flex shrink-0 items-center gap-2 rounded-md text-navy-600 hover:text-star-700" aria-label="Accueil Capella CRM">
            <span className="md:hidden"><CapellaStarWrap /></span>
            <span className="hidden font-medium md:inline">Accueil</span>
          </Link>
          {currentApp && <>
            <ChevronRight size={14} className="hidden shrink-0 text-navy-400 md:block" aria-hidden />
            <span className="truncate font-semibold text-navy-900">{currentApp.label}</span>
          </>}
          {currentItem && currentItem.label !== currentApp?.label && <><ChevronRight size={14} className="hidden shrink-0 text-navy-400 sm:block" aria-hidden /><span className="hidden truncate text-navy-600 sm:inline">{currentItem.label}</span></>}
        </nav>
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
        <div className="relative">
          <button ref={appsButtonRef} type="button" onClick={() => { if (!hasVisibleApps) return; if (appsOpenRef.current) closeApps("toggle"); else { appsOpenRef.current = true; setAppsOpen(true); } }} onKeyDown={(event) => { if (event.key === "Escape" && appsOpen) { event.preventDefault(); closeApps("escape"); } }} aria-label="Applications" aria-expanded={Boolean(appsOpen && hasVisibleApps)} {...(hasVisibleApps ? { "aria-haspopup": "true" as const, "aria-controls": "apps-menu" } : { "aria-disabled": true as const, "aria-describedby": "apps-empty-hint" })} title={hasVisibleApps ? undefined : "Aucune application accessible"} className="crm-top-control inline-flex h-10 items-center gap-2 rounded-lg px-2.5 text-[13px] font-medium aria-disabled:cursor-not-allowed"><LayoutGrid size={16} aria-hidden /><span className="hidden sm:inline">Applications</span><ChevronDown size={13} className="hidden sm:block" aria-hidden /></button>
          {!hasVisibleApps && <span id="apps-empty-hint" className="sr-only">Aucune application accessible</span>}
          {appsOpen && hasVisibleApps ? (<><button ref={appsOverlayRef} type="button" aria-label="Fermer le menu applications" tabIndex={-1} aria-hidden="true" onMouseDown={(event) => event.preventDefault()} className="fixed inset-0 z-30 cursor-default" onClick={() => closeApps("overlay")} /><div id="apps-menu" ref={appsMenuRef} onFocus={() => { menuHostedFocusRef.current = true; }} onKeyDown={onAppsMenuKeyDown} onBlur={onAppsMenuBlur} onMouseDown={onAppsMenuMouseDown} className="crm-workspace-menu absolute z-40 mt-2 w-64 rounded-xl bg-white p-2 sm:right-0">{visibleApps.map((app, index) => { const Icon = app.icon; return (<Link key={app.id} ref={index === 0 ? firstAppLinkRef : undefined} href={app.href} prefetch={false} onClick={(event) => { if (shouldArmLinkFocus(event)) { if (linkPurgeRef.current) clearTimeout(linkPurgeRef.current); const target = app.href.split("?")[0]; const armedAt = Date.now(); linkTargetRef.current = target; linkPurgeRef.current = setTimeout(() => { const navigated = linkTargetRef.current !== target; if (shouldPurgeLinkTarget(armedAt, Date.now(), navigated)) linkTargetRef.current = null; linkPurgeRef.current = null; }, LINK_FOCUS_PURGE_MS); } closeApps("link"); }} className="flex items-center gap-3 rounded-lg px-2.5 py-2 text-[13px] text-navy-700 hover:bg-navy-50 hover:text-navy-900"><span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${app.iconClass}`}><Icon size={16} strokeWidth={1.8} aria-hidden /></span><span className="font-medium">{app.label}</span></Link>); })}</div></>) : null}
        </div>
          <NotificationBell />
          <Link prefetch={false} href="/deconnexion" className="crm-top-control inline-flex h-10 w-10 items-center justify-center rounded-lg md:hidden" aria-label="Se déconnecter" title="Se déconnecter"><LogOut size={16} aria-hidden /></Link>
        </div>
      </header>
      {currentApp && sections.length > 0 && (
        <details ref={mobileNavRef} key={pathname} className="crm-mobile-nav border-b border-navy-200 bg-white md:hidden">
          <summary className="flex min-h-11 cursor-pointer items-center gap-2 px-4 py-2 text-[13px] font-semibold text-navy-700">
            <Menu size={16} aria-hidden />
            <span className="flex-1">{currentItem?.label ?? `Menu ${currentApp.label}`}</span>
            <ChevronDown size={15} className="crm-mobile-chevron" aria-hidden />
          </summary>
          <nav aria-label="Navigation mobile" className="space-y-3 px-3 pb-3">
            {sections.map((section) => (
              <div key={section.titre}>
                {sections.length > 1 && <p className="px-2 pb-1 text-xs font-semibold text-navy-500">{section.titre}</p>}
                <ul>
                  {section.items.map((item) => (
                    <li key={item.href}>
                      <Link prefetch={false} href={item.href} aria-current={currentItem === item ? "page" : undefined} onClick={() => { if (mobileNavRef.current) mobileNavRef.current.open = false; }} className="crm-mobile-link flex min-h-10 items-center gap-2.5 rounded-lg px-2 py-2 text-sm">
                        <item.icon size={16} aria-hidden />{item.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>
        </details>
      )}
      <div id="crm-content" tabIndex={-1}>{children}</div>
    </div>
  </div>;
}

function CapellaStarWrap() {
  return <span className="crm-brand-mark"><CapellaStar className="h-7 w-7" /></span>;
}
