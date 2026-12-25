import { IconShoppingBag, IconTool } from '@tabler/icons-react';
import { MarketplaceHubSection } from '@simple/ui/marketplace';
import { getOperatorProductCategories, getOperatorServiceCategories } from '@simple/utils';

const SERVICE_CATEGORIES = ['maintenance', 'car_wash', 'mechanics', 'rt', 'tow'];
const PRODUCT_CATEGORIES = ['protection', 'stickers', 'interior', 'exterior'];

export function AutomotiveHubSection() {
    return (
        <MarketplaceHubSection
            title="Todo para tu auto"
            cards={[
                {
                    title: 'Servicios',
                    text: 'Talleres, lavados y asistencia',
                    href: '/servicios',
                    icon: <IconTool size={20} />,
                    categories: getOperatorServiceCategories('autos').filter(({ id }) => SERVICE_CATEGORIES.includes(id)),
                },
                {
                    title: 'Productos',
                    text: 'Accesorios y protección',
                    href: '/productos',
                    icon: <IconShoppingBag size={20} />,
                    categories: getOperatorProductCategories('autos').filter(({ id }) => PRODUCT_CATEGORIES.includes(id)),
                },
            ]}
        />
    );
}
