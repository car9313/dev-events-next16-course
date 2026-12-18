'use client'

import Image from "next/image"
import Link from "next/link"

const ExploreBtn = () => {
    return (
        <Link href="/events" id="explore-btn" className="mt-7 mx-auto">
            Ver todos los eventos
            <Image
                src="/icons/arrow-down.svg"
                alt="arrow-down"
                width={20}
                height={20}
            />
        </Link>
    )
}
export default ExploreBtn
