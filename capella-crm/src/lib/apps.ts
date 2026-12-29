import type { LucideIcon } from "lucide-react";
import {
  Target, Building2, FileCheck2, Landmark, ShieldCheck, Calculator, BarChart3, Settings, Mail,
  MapPin, Search, BriefcaseBusiness, Users, CircleDollarSign, FileDown, Clock3,
} from "lucide-react";
import { canAccessPath, hasPermission, hasAnyPermission } from "./permissions";
import type { Profile } from "./domain/database.types";

export type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  needs?: (p: Profile) => boolean;
};

export type NavSection = {
  titre: string;
  href: string;
  icon: LucideIcon;
  items: NavItem[];
};

export type CrmApp = {
  id: string;
  label: string;
  description: string;
  href: string;
  icon: LucideIcon;
  iconClass: string;
  /** Préfixes de routes qui appartiennent à ce pôle (détection de l'app courante). */
  routes: string[];
  nav: NavSection[];
  needs: (profile: Profile) => boolean;
};

/**
 * Vrai si le profil peut voir l'application. L'URL est normalisée (query ignorée).
 * Audit (revue v8) : aucun `href` d'application de CRM_APPS ne porte de query —
 * /journee, /partenaires, /adv, /belgique, /qualite, /commissions, /pilotage,
 * /admin/commerciaux, /email. La normalisation est donc défensive ; canAccessPath
 * reste le contrôle d'accès attendu pour ces routes (seule la nav utilise ?tab=).
 */
export function canSeeApp(profile: Profile, app: CrmApp): boolean {
  return app.needs(profile) && canAccessPath(profile, app.href.split("?")[0]);
}

const section = (titre: string, href: string, icon: LucideIcon, items: NavItem[]): NavSection => ({ titre, href, icon, items });

export const teamDossiers={href:'/pilotage?vue=dossiers',label:'Dossiers de l’équipe',needs:(p:Profile)=>hasPermission(p,'administration')};

export const partnerOverview={href:'/pilotage?vue=apporteurs',label:'Suivi des apporteurs',needs:teamDossiers.needs};

export function appDestination(profile:Profile, id:string, href:string) {
  if(id==='ventes')return '/suivi-acd';
  if(id==='belgique'&&hasPermission(profile,'belgique_encodage')&&!hasPermission(profile,'administration'))return '/belgique/encoder';
  return href;
}

export const CRM_APPS: CrmApp[] = [
  {
    id:"equipes", label:"Équipes", description:"Activité des membres de mes équipes.",
    href:"/equipe", routes:["/equipe"], icon:Users, iconClass:"text-blue-600", nav:[],
    needs:p=>hasPermission(p,'equipe')&&!hasAnyPermission(p,['administration','crm']),
  },
  {
    id:"exports", label:"Exports CRM", description:"Télécharger les données autorisées.",
    href:"/admin/export", routes:["/admin/export"], icon:FileDown, iconClass:"text-blue-600", nav:[],
    needs:p=>hasPermission(p,'export')&&!hasPermission(p,'administration'),
  },
  {
    id:"corbeille", label:"Corbeille", description:"Gérer les dossiers supprimés.",
    href:"/admin/corbeille", routes:["/admin/corbeille"], icon:BriefcaseBusiness, iconClass:"text-blue-600", nav:[],
    needs:p=>hasPermission(p,'crm_gestion')&&!hasPermission(p,'administration'),
  },
  {
    id: "terrain",
    label: "Terrain",
    description: "Visites, contacts collectés et prochaines actions.",
    href: "/prospection/terrain", icon: MapPin, iconClass: "bg-sky-50 text-sky-700",
    routes: ["/prospection/terrain"],
    nav: [section("Terrain", "/prospection/terrain", MapPin, [
      {href:"/prospection/terrain",label:"Mon suivi",icon:MapPin},
      {href:"/prospection/terrain?vue=visites",label:"Mes visites",icon:MapPin},
      {href:"/prospection/terrain?vue=opportunites",label:"Opportunités",icon:FileCheck2},
      {href:"/prospection/terrain?vue=acd",label:"Suivi ACD",icon:FileCheck2},
    ])],
    needs: (p) => hasAnyPermission(p, ["terrain","administration"]),
  },
  {
    id: "ventes",
    label: "Vente",
    description: "Suivi commercial et prospection : journée, échéances, clients, leads.",
    href: "/journee",
    icon: Target,
    iconClass: "bg-star-50 text-star-600",
    routes: ["/journee", "/agenda", "/echeances", "/mes-clients", "/conversion", "/suivi-acd", "/prospection"],
    nav: [
      section("Vente", "/journee", Target, [
        { href: "/journee", label: "Ma journée", icon: Target },
        // STAND-BY : entrée Échéances retirée de la nav (retour prévu), même
        // traitement qu’Agenda — retirée, pas masquée par needs:false.
        { href: "/prospection", label: "Prospection", icon: Search },
        { href: "/suivi-acd", label: "Pipeline commercial", icon: FileCheck2 },
        { href: "/mes-clients", label: "Portefeuille", icon: Building2 },
        { href: "/parametres", label: "Paramètres", icon: Settings },
      ]),
    ],
    needs: (p) => hasAnyPermission(p, ["crm", "administration"]),
  },
  {
    id: "apporteurs",
    label: "Apporteurs",
    description: "Opportunités, cotations et portefeuille.",
    href: "/partenaires",
    icon: Building2,
    iconClass: "bg-blue-50 text-blue-600",
    routes: ["/partenaires"],
    nav: [
      section("Apporteurs", "/partenaires/portefeuille", Building2, [
        { href: "/partenaires", label: "Tableau de bord", icon: BarChart3 },
        { href: "/partenaires/opportunites", label: "Opportunités", icon: Target },
        { href: "/partenaires/cotations", label: "Demandes de cotation", icon: BriefcaseBusiness },
        { href: "/partenaires/suivi-acd", label: "Suivi des ACD", icon: FileCheck2 },
        { href: "/partenaires/portefeuille", label: "Portefeuille", icon: Building2 },
      ]),
    ],
    needs: (p) => hasAnyPermission(p, ["apporteur", "administration"]),
  },
  {
    id: "adv",
    label: "ADV",
    description: "Demandes de cotation, comparatifs, ACD et contrats.",
    href: "/adv",
    icon: FileCheck2,
    iconClass: "bg-indigo-50 text-indigo-600",
    routes: ["/adv", "/admin/acd"],
    nav: [
      section("ADV", "/adv", FileCheck2, [
        { href: "/adv", label: "File de traitement", icon: FileCheck2 },
        { href: "/adv?vue=cotations", label: "Demandes de cotation", icon: BriefcaseBusiness },
        { href: "/adv?vue=attente-cotation", label: "Attente de cotation", icon: Clock3 },
        { href: "/adv?vue=contrats", label: "Contrats", icon: FileCheck2 },
        { href: "/admin/acd", label: "Demandes d’ACD", icon: BriefcaseBusiness },
      ]),
    ],
    needs: (p) => hasAnyPermission(p, ["adv", "administration"]),
  },
  {
    id: "belgique",
    label: "Belgique",
    description: "Production, encodage et base clients MEGA.",
    href: "/belgique",
    icon: Landmark,
    iconClass: "bg-amber-50 text-amber-600",
    routes: ["/belgique"],
    nav: [
      section("Belgique", "/belgique", Landmark, [
        { href: "/belgique", label: "Production", icon: Landmark },
        { href: "/belgique?tab=clients", label: "Base clients", icon: Users },
        { href: "/belgique/encoder", label: "Encoder une vente", icon: FileCheck2, needs: (p) => hasAnyPermission(p, ["belgique_encodage", "belgique_centre"]) },
      ]),
    ],
    needs: (p) => hasAnyPermission(p, ["belgique_lecture", "belgique_centre", "belgique_encodage", "administration"]),
  },
  {
    id: "qualite",
    label: "Qualité",
    description: "Contrôles qualité des ventes, par agent.",
    href: "/qualite",
    icon: ShieldCheck,
    iconClass: "bg-violet-50 text-violet-600",
    routes: ["/qualite"],
    nav: [
      section("Qualité", "/qualite", ShieldCheck, [
        { href: "/qualite", label: "Tableau qualité", icon: ShieldCheck },
        { href: "/qualite/agents", label: "Centres et agents", icon: BarChart3, needs: (p) => hasAnyPermission(p, ["administration", "qualite"]) },
      ]),
    ],
    needs: (p) => hasAnyPermission(p, ["qualite", "administration"]),
  },
  {
    id: "comptabilite",
    label: "Comptabilité",
    description: "France · commissions et règlements. Belgique · facturation et cycles MEGA.",
    href: "/commissions",
    icon: Calculator,
    iconClass: "bg-cyan-50 text-cyan-600",
    routes: ["/commissions", "/comptabilite"],
    nav: [
      section("Comptabilité", "/commissions", Calculator, [
        { href: "/commissions", label: "Commissions et comptes", icon: CircleDollarSign },
        { href: "/comptabilite/belgique", label: "Belgique : factures et commissions", icon: CircleDollarSign },
      ]),
    ],
    needs: (p) => hasAnyPermission(p, ["administration", "comptabilite"]),
  },
  {
    id: "pilotage",
    label: "Pilotage",
    description: "Statistiques et dossiers · Ventes, Terrain et Apporteurs.",
    href: "/pilotage",
    icon: BarChart3,
    iconClass: "bg-teal-50 text-teal-600",
    routes: ["/pilotage", "/equipe"],
    nav: [
      section("Pilotage", "/pilotage", BarChart3, [
        { href: "/pilotage", label: "Tableau de bord", icon: BarChart3 },
        { ...teamDossiers, icon: Users },
        { ...partnerOverview, icon: Building2 },
        { href: "/equipe", label: "KPI des équipes", icon: BarChart3 },
      ]),
    ],
    needs: (p) => hasPermission(p, "administration") || (hasPermission(p,"equipe") && hasPermission(p,"crm")),
  },
  {
    id: "admin",
    label: "Administration",
    description: "Comptes, accès, produits, centres et outils.",
    href: "/admin/commerciaux",
    icon: Settings,
    iconClass: "bg-slate-100 text-slate-600",
    routes: ["/admin"],
    nav: [
      section("Comptes & accès", "/admin/commerciaux", Users, [
        { href: "/admin/commerciaux", label: "Création de comptes", icon: Users },
        { href: "/admin/equipes", label: "Équipes partenaires", icon: Users },
      ]),
      section("Outils", "/admin/produits", Settings, [
        { href: "/admin/produits", label: "Produits d’encodage", icon: Building2 },
        { href: "/admin/centres", label: "Comptes centres et agents", icon: Building2 },
        { href: "/admin/reservoir", label: "Réservoir", icon: BarChart3 },
        { href: "/admin/emails", label: "Modèles e-mail", icon: Mail },
        { href: "/admin/boites-email", label: "Boîtes e-mail", icon: Mail },
        { href: "/admin/corbeille", label: "Corbeille", icon: ShieldCheck },
      ]),
    ],
    needs: (p) => hasPermission(p, "administration"),
  },
  {
    id: "messagerie",
    label: "Messagerie",
    description: "E-mails et modèles de communication.",
    href: "/email",
    icon: Mail,
    iconClass: "bg-sky-50 text-sky-600",
    routes: ["/email", "/popup/email"],
    nav: [
      section("Messagerie", "/email", Mail, [
        { href: "/email", label: "Mon email", icon: Mail },
      ]),
    ],
    needs: (p) => hasAnyPermission(p, ["email", "administration"]),
  },
];
