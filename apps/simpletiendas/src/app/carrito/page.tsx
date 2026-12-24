import { CartGroups } from '@/components/cart/cart-groups';
import { StoreFrame } from '@/components/layout/store-frame';
import { DeliveryPicker } from '@/components/public/delivery-picker';

export default function CarritoPage() {
    return (
        <StoreFrame>
            <div className="mx-auto grid w-full max-w-3xl grid-cols-[minmax(0,1fr)] gap-4 px-5 pt-3 pb-12 lg:pt-8">
                <h1 className="type-page-title">Tu carro</h1>
                <DeliveryPicker />
                <CartGroups />
            </div>
        </StoreFrame>
    );
}
