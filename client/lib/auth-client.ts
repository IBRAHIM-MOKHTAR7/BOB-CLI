import { clientEnv } from "@/lib/env"

import { createAuthClient } from "better-auth/react"

import { deviceAuthorizationClient } from "better-auth/client/plugins"

export const authClient = createAuthClient({
    baseURL: clientEnv().appUrl,

    plugins: [
        deviceAuthorizationClient(),
    ],
})
