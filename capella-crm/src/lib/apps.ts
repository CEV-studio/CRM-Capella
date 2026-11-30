import type { LucideIcon } from "lucide-react";
import {
  Target, Building2, FileCheck2, Landmark, ShieldCheck,
  Calculator, BarChart3, Settings, Mail,
} from "lucide-react";
import { hasPermission, hasAnyPermission } from "./permissions";
import type { Profile } from "./domain/database.types";

export type CrmApp = {
  id: string;
  label: string;
  description: string;
  href: string;
  icon: LucideIcon;
  iconClass: string;
  needs: (profile: Profile) => boolean;
};

export const CRM_APPS: CrmApp[] = [
  {
    id: "ventes",
    label: "Ventes",
    description: "Suivi commercial et prospection : journée, échéances, clients, leads.",
    href: "/journee",
    icon: Target,
    iconClass: "bg-star-50 text-star-600",
    needs: (p) => hasAnyPermission(p, ["crm", "crm_gestion", "administration"]),
  },
  {
    id: "apporteurs",
    label: "Apporteurs",
    description: "Opportunités, cotations et portefeuille.",
    href: "/partenaires/portefeuille",
    icon: Building2,
    iconClass: "bg-blue-50 text-blue-600",
    needs: (p) => hasAnyPermission(p, ["apporteur", "adv", "administration"]),
  },
  {
    id: "adv",
    label: "ADV",
    description: "Dossiers et demandes d’ACD à traiter.",
    href: "/adv",
    icon: FileCheck2,
    iconClass: "bg-indigo-50 text-indigo-600",
    needs: (p) => hasAnyPermission(p, ["adv", "administration"]),
  },
  {
    id: "belgique",
    label: "Belgique",
    description: "Production, encodage et base clients MEGA.",
    href: "/belgique",
    icon: Landmark,
    iconClass: "bg-amber-50 text-amber-600",
    needs: (p) => hasAnyPermission(p, ["belgique_lecture", "belgique_centre", "belgique_encodage", "qualite", "administration"]),
  },
  {
    id: "qualite",
    label: "Qualité",
    description: "Contrôles qualité des ventes, par agent.",
    href: "/qualite",
    icon: ShieldCheck,
    iconClass: "bg-violet-50 text-violet-600",
    needs: (p) => hasAnyPermission(p, ["qualite", "administration"]),
  },
  {
    id: "comptabilite",
    label: "Comptabilité",
    description: "Commissions, factures, exports et comptabilité Belgique.",
    href: "/commissions",
    icon: Calculator,
    iconClass: "bg-cyan-50 text-cyan-600",
    needs: (p) => hasPermission(p, "administration"),
  },
  {
    id: "pilotage",
    label: "Pilotage",
    description: "KPI : chiffre d’affaires, équipes et performance.",
    href: "/pilotage",
    icon: BarChart3,
    iconClass: "bg-teal-50 text-teal-600",
    needs: (p) => hasAnyPermission(p, ["administration", "crm", "equipe"]),
  },
  {
    id: "admin",
    label: "Admin",
    description: "Comptes, accès, produits, centres et outils.",
    href: "/admin/commerciaux",
    icon: Settings,
    iconClass: "bg-slate-100 text-slate-600",
    needs: (p) => hasPermission(p, "administration"),
  },
  {
    id: "messagerie",
    label: "Messagerie",
    description: "E-mails et modèles de communication.",
    href: "/email",
    icon: Mail,
    iconClass: "bg-sky-50 text-sky-600",
    needs: (p) => hasAnyPermission(p, ["email", "administration"]),
  },
];
