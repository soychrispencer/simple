import type { TiendaFeaturedStoreCardView } from '@simple/types';
import { OperatorDirectoryCard } from '@simple/ui/listings';
import { couponLabel, ratingLabel } from '@/lib/format';

export function StoreCard({ store }: { store: TiendaFeaturedStoreCardView }) {
    const coupon = store.activeCoupons?.[0];
    return (
        <OperatorDirectoryCard
            appId="simpletiendas"
            href={`/tienda/${store.slug}`}
            name={store.displayName}
            coverUrl={store.bannerUrl ?? store.previewProducts.find((product) => product.primaryImageUrl)?.primaryImageUrl}
            logoUrl={store.logoUrl}
            tags={[store.isVerified ? 'Verificada' : null, coupon ? couponLabel(coupon) : null].filter((tag): tag is string => Boolean(tag))}
            details={[
                [store.communeName, ratingLabel(store)].filter(Boolean).join(', '),
                store.shippingConfig.freeShippingOverClp != null ? 'Con envío gratis' : null,
            ]}
            foot={<span className="font-semibold">{store.productCount} {store.productCount === 1 ? 'producto' : 'productos'}</span>}
        />
    );
}
