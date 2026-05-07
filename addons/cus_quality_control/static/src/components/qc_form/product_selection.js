/** @odoo-module **/

import { Component } from "@odoo/owl";

export class ProductSelection extends Component {
    static template = "cus_quality_control.ProductSelection";

    static props = {
        layoutMode: { type: String },
        mode: { type: String },
        products: { type: Array },
        selectedProductId: { type: Number, optional: true },
        onSelect: { type: Function },
    };

    static defaultProps = {
        selectedProductId: null,
    };

    onSelectChange(ev) {
        const raw = ev.target.value;
        if (!raw) {
            return;
        }
        this.props.onSelect(parseInt(raw, 10));
    }
}
