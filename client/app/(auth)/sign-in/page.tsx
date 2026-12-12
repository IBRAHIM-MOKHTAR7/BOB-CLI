"use client"

import { LoginForm } from '@/components/login-form'

import { Spinner } from '@/components/ui/spinner';

import { authClient } from '@/lib/auth-client';

import { useRouter } from 'next/navigation';

import { useEffect } from 'react';

import React from 'react'

const Page = () => {

    const { data, isPending, } = authClient.useSession();
    const router = useRouter();

    useEffect(() => {
        if (!isPending && data?.session && data?.user) {
            router.replace("/")
        }
    }, [isPending, data, router])

    if (isPending) {
        return (
            <div className="flex flex-col items-center justify-center h-screen">
                <Spinner />
            </div>
        )
    }

    if (data?.session && data?.user) {
        return null
    }

    return (

        <LoginForm />

    )
}

export default Page
