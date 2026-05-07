/** @odoo-module **/

import { Component } from "@odoo/owl";

export class QcFormHeader extends Component {
    static template = "cus_quality_control.QcFormHeader";

    static props = {
        mode: { type: String },
        layoutMode: { type: String },
    };

    get headerTitle() {
        if (this.props.mode === "edit") {
            return "Edit Quality Control Result";
        }
        return "Quality Control Form";
    }
}
