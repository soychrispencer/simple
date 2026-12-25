'use client';

import { CustomersFrame } from '@/components/customers/customers-frame';
import { FeedbackTab } from '@/components/customers/promotions-tabs';

export default function FeedbackPage() {
    return <CustomersFrame title="Opiniones">{(location) => <FeedbackTab key={location.id} location={location} />}</CustomersFrame>;
}
