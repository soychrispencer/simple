import { IconShoppingBag, IconTool } from '@tabler/icons-react';
import { MarketplaceHubSection } from '@simple/ui/marketplace';
import { getOperatorProductCategories, getOperatorServiceCategories } from '@simple/utils';

const SERVICE_CATEGORIES = ['cleaning', 'maintenance', 'moving', 'appraisal'];
const PRODUCT_CATEGORIES = ['interior', 'exterior', 'tools', 'other'];

export function PropertyHubSection() {
    return (
        <MarketplaceHubSection
            title="Todo para tu hogar"
            cards={[
                {
                    title: 'Servicios',
                    text: 'Aseo, mudanzas y tasaciones',
                    href: '/servicios',
                    icon: <IconTool size={20} />,
                    categories: getOperatorServiceCategories('propiedades').filter(({ id }) => SERVICE_CATEGORIES.includes(id)),
                },
                {
                    title: 'Productos',
                    text: 'Decoración y herramientas',
                    href: '/productos',
                    icon: <IconShoppingBag size={20} />,
                    categories: getOperatorProductCategories('propiedades').filter(({ id }) => PRODUCT_CATEGORIES.includes(id)),
                },
            ]}
        />
    );
}
