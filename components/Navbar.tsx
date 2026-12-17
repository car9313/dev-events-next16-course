import Image from "next/image";
import Link from "next/link";

import { logoutAction } from "@/lib/auth/actions";
import { getCurrentUser } from "@/lib/auth/session";

export default async function Navbar() {
    const user = await getCurrentUser();
    const canCreateEvents = user?.role === 'organizer' || user?.role === 'admin';

    return (
        <header>
            <nav>
                <Link href="/" className="logo">
                    <Image src="/icons/logo.png" alt="DevEvents" width={24} height={24} />
                </Link>
                <ul>
                    <li><Link href="/">Inicio</Link></li>
                    <li><Link href="/#events">Eventos</Link></li>
                    {user?.role === 'admin' && <li><Link href="/admin">Admin</Link></li>}
                    {canCreateEvents && <li><Link href="/panel">Panel</Link></li>}
                    {user ? (
                        <>
                            <li><Link href="/account">Mi cuenta</Link></li>
                            <li>
                                <form action={logoutAction}>
                                    <button type="submit" className="cursor-pointer">Cerrar sesión</button>
                                </form>
                            </li>
                        </>
                    ) : (
                        <>
                            <li><Link href="/login">Ingresar</Link></li>
                            <li><Link href="/register">Registrarse</Link></li>
                        </>
                    )}
                </ul>
            </nav>
        </header>
    )
}
