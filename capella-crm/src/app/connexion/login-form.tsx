"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertCircle, ArrowRight, Eye, EyeOff, LoaderCircle } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Button, Input } from "@/components/ui";
import { signInPreview } from "./preview";

export function LoginForm({ preview = false }: { preview?: boolean }) {
  const router = useRouter();
  const params = useSearchParams();
  const suite = params.get("suite") ?? "/";
  const motif = params.get("motif");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [erreur, setErreur] = useState<string | null>(
    motif === "compte-desactive"
      ? "Votre compte a été désactivé. Contactez Jeremy."
      : null,
  );
  const [enCours, setEnCours] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErreur(null);
    setEnCours(true);

    if (preview) {
      if (await signInPreview(email, password).catch(() => false)) {
        window.location.replace("/");
      } else {
        setErreur("Connexion à l’essai impossible. Vérifiez vos identifiants de test.");
        setEnCours(false);
      }
      return;
    }

    const supabase = createClient();
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });

    if (error) {
      setErreur(
        error.message === "Invalid login credentials"
          ? "Email ou mot de passe incorrect."
          : error.message,
      );
      setEnCours(false);
      return;
    }

    router.replace(suite);
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4" aria-busy={enCours}>
      <div>
        <label htmlFor="connexion-email" className="mb-1.5 block text-sm font-medium text-navy-800">Adresse e-mail</label>
        <Input
          id="connexion-email"
          className="h-11"
          type="email"
          name="email"
          autoComplete="username"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="prenom@capellaenergy.fr"
        />
      </div>

      <div>
        <label htmlFor="connexion-password" className="mb-1.5 block text-sm font-medium text-navy-800">Mot de passe</label>
        <div className="relative">
          <Input
            id="connexion-password"
            className="h-11 pr-12"
            type={passwordVisible ? "text" : "password"}
            name="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <button type="button" onClick={() => setPasswordVisible((visible) => !visible)}
            aria-label={passwordVisible ? "Masquer le mot de passe" : "Afficher le mot de passe"}
            className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-lg text-navy-500 hover:bg-navy-50 hover:text-navy-900">
            {passwordVisible ? <EyeOff size={17} aria-hidden /> : <Eye size={17} aria-hidden />}
          </button>
        </div>
      </div>

      {erreur ? (
        <p
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-800"
        >
          <AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden />
          {erreur}
        </p>
      ) : null}

      <Button type="submit" className="mt-1 w-full" disabled={enCours}>
        {enCours ? "Connexion…" : "Se connecter"}
        {enCours ? <LoaderCircle size={15} className="motion-safe:animate-spin" aria-hidden /> : <ArrowRight size={16} aria-hidden />}
      </Button>
    </form>
  );
}
