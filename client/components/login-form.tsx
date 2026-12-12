"use client";

import Image from "next/image";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";

import { authClient } from "@/lib/auth-client";

import { clientEnv } from "@/lib/env";

import { ShieldCheck, Terminal, Sparkles, Lock } from "lucide-react";

import { toast } from "sonner";

export function LoginForm() {

  const [isLoading, setIsLoading] = useState(false);

  const onLogin = async () => {

    setIsLoading(true);
    try {

      await authClient.signIn.social({
        provider: "github",

        callbackURL: clientEnv().appUrl,
      });
     } catch (err: unknown) {

       const message = err instanceof Error ? err.message : "Failed to initiate GitHub login";
       toast.error(message);

      setIsLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen w-full flex-col items-center justify-center px-4 py-12 relative overflow-hidden">

      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[500px] h-[500px] bg-indigo-500/10 rounded-full blur-3xl pointer-events-none -z-10" />
      <div className="absolute bottom-1/4 left-1/3 -translate-x-1/2 w-[350px] h-[350px] bg-cyan-500/10 rounded-full blur-3xl pointer-events-none -z-10" />

      <div className="w-full max-w-lg flex flex-col items-center gap-6">

        <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border border-zinc-700/80 bg-zinc-900/80 backdrop-blur-md shadow-sm">
          <span className="relative flex h-2 w-2">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
            <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
          </span>
          <Terminal className="w-3.5 h-3.5 text-cyan-400" />
          <span className="text-xs font-mono font-medium text-zinc-300 tracking-wider">
            BOB // AI CLI AGENT
          </span>
        </div>

        <div className="relative w-full max-w-sm aspect-[500/300] flex items-center justify-center">
          <Image
            src="/login.svg"
            alt="BOB CLI Authentication"
            width={460}
            height={280}
            priority
            className="w-full h-auto drop-shadow-2xl select-none"
          />
        </div>

        <div className="text-center space-y-2">
          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-zinc-100">
            Welcome Back! to <span className="bg-gradient-to-r from-indigo-400 via-cyan-400 to-purple-400 bg-clip-text text-transparent">BOB CLI</span>
          </h1>
          <p className="text-sm text-zinc-400 max-w-sm mx-auto">
            Authorize your terminal to start interacting with the AI agent seamlessly.
          </p>
        </div>

        <Card className="w-full border-2 border-dashed border-zinc-700/80 bg-zinc-900/60 backdrop-blur-xl shadow-2xl rounded-2xl overflow-hidden">
          <CardContent className="p-6 sm:p-8 space-y-5">
            <div className="space-y-3">

              <Button
                variant="outline"
                className="w-full h-12 text-sm font-semibold border-zinc-600/80 bg-zinc-800/80 hover:bg-zinc-700/90 text-zinc-100 hover:text-white rounded-xl transition-all duration-200 shadow-md hover:shadow-indigo-500/10 flex items-center justify-center gap-3 cursor-pointer disabled:opacity-60"
                type="button"
                disabled={isLoading}
                onClick={onLogin}
              >
                {isLoading ? (
                  <>
                    <Spinner className="w-4 h-4 text-zinc-200" />
                    <span>Connecting with GitHub...</span>
                  </>
                ) : (
                  <>

                    <Image
                      src="/github.svg"
                      alt="GitHub"
                      width={18}
                      height={18}
                      className="size-4.5 dark:invert brightness-0 invert"
                    />
                    <span>Continue with GitHub</span>
                  </>
                )}
              </Button>
            </div>

            <div className="pt-2 border-t border-dashed border-zinc-800 flex items-center justify-between text-[11px] text-zinc-500 font-mono">
              <span className="flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                OAuth 2.0 Device Flow
              </span>
              <span className="flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-cyan-400" />
                Encrypted Session
              </span>
            </div>
          </CardContent>
        </Card>

        <div className="flex items-center gap-4 text-xs text-zinc-500">
          <span className="flex items-center gap-1">
            <Sparkles className="w-3.5 h-3.5 text-indigo-400" /> Powered by Better Auth
          </span>
          <span>•</span>
          <span>Fast & Secure</span>
        </div>
      </div>
    </div>
  );
}
