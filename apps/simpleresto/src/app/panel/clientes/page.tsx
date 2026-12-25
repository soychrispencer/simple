'use client';

import { CustomersFrame } from '@/components/customers/customers-frame';
import { CustomersTab } from '@/components/customers/customers-tab';

export default function CustomersPage() {
    return <CustomersFrame title="Clientes">{(location, money) => <CustomersTab key={location.id} location={location} money={money} />}</CustomersFrame>;
}
