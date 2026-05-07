from odoo import models, fields, api
from odoo.exceptions import UserError
from ..controllers.qc_sample_helper import assign_lot_names


class StockPicking(models.Model):
    _inherit = 'stock.picking'

    cus_quality_control = fields.Html(
        string='Quality Control',
        help='Quality control data with history tracking'
    )
    cus_is_qc_validated = fields.Boolean(
        string='QC Validated',
        compute='_compute_cus_is_qc_validated',
        store=False,
        help='Check if QC measurements are validated (quality.check has measure values) to '
             'determine whether to display the validate and edit quality control buttons'
    )

    @api.depends('cus_quality_control')
    def _compute_cus_is_qc_validated(self):
        """Check if QC is validated by checking if quality.check records have measure values"""
        for picking in self:
            if not picking.cus_quality_control:
                picking.cus_is_qc_validated = False
                continue

            quality_checks = self.env['quality.check'].search([
                ('picking_id', '=', picking.id)
            ])

            if not quality_checks:
                picking.cus_is_qc_validated = False
            else:
                picking.cus_is_qc_validated = all(qc.measure for qc in quality_checks)

    def action_open_qc_edit_form_owl(self):
        """Open QC OWL edit form with existing data - DESKTOP LAYOUT."""
        self.ensure_one()
        
        # Import here to avoid circular dependency
        from ..controllers.qc_sample_helper import get_existing_qc_data
        
        # Get existing QC data
        qc_data = get_existing_qc_data(self.id)
        
        if not qc_data:
            # No existing data - redirect to normal create mode
            return {
                'type': 'ir.actions.client',
                'tag': 'qc_form_owl',
                'context': {
                    'layout_mode': 'desktop',  # Force desktop layout
                },
            }
        
        # Store data in context to pass to OWL component
        return {
            'type': 'ir.actions.client',
            'tag': 'qc_form_owl',
            'context': {
                'edit_mode': True,
                'picking_id': self.id,
                'qc_data': qc_data,
                'layout_mode': 'desktop',  # Force desktop layout
            },
        }

    def action_open_qc_validation_wizard(self):
        """Open QC validation wizard with confirmation."""
        self.ensure_one()

        # Check if all products have QC data
        QualityCheckSample = self.env['cus.quality.check.sample']

        # Get all products in this picking
        all_products = self.move_ids.filtered(
            lambda m: m.state != 'cancel'
        ).mapped('product_id')

        if all_products:
            # Get products that have active QC samples
            qc_samples = QualityCheckSample.search([
                ('picking_id', '=', self.id),
                ('sample_status', '=', 'active')
            ])
            products_with_qc = qc_samples.mapped('product_id')

            # Find products without QC
            products_without_qc = all_products - products_with_qc

            if products_without_qc:
                missing_product_names = [p.display_name for p in products_without_qc]
                missing_list = '\n• '.join(missing_product_names)
                raise UserError(
                    f"Tidak dapat memvalidasi hasil QC!\n\n"
                    f"Produk berikut belum di-QC:\n• {missing_list}\n\n"
                    f"Silakan lengkapi QC untuk semua produk terlebih dahulu."
                )

        # Create wizard record
        wizard = self.env['qc.validation.wizard'].create({
            'picking_id': self.id,
        })

        return {
            'name': 'Konfirmasi Validasi QC',
            'type': 'ir.actions.act_window',
            'res_model': 'qc.validation.wizard',
            'res_id': wizard.id,
            'view_mode': 'form',
            'target': 'new',
        }

    def action_validate_qc(self):
        """Validate QC measurements and assign lot names."""
        self.ensure_one()

        QCSample = self.env['cus.quality.check.sample']
        QualityCheck = self.env['quality.check']

        # Get all products that have QC samples
        qc_samples = QCSample.search([
            ('picking_id', '=', self.id),
            ('sample_status', '=', 'active'),
        ])

        if not qc_samples:
            raise UserError('Tidak ada data QC untuk divalidasi.')

        # Group by product
        products = qc_samples.mapped('product_id')

        for product in products:
            product_samples = qc_samples.filtered(
                lambda x: x.product_id == product
            )

            # Collect point values for minimum calculation
            point_values = {}
            for sample in product_samples:
                for line in sample.line_ids:
                    point_id = line.check_id.point_id.id

                    for value_rec in line.value_ids:
                        if point_id not in point_values:
                            point_values[point_id] = []
                        point_values[point_id].append(float(value_rec.value))

            # Update quality.check with minimum values
            for point_id, values in point_values.items():
                if values:
                    min_value = min(values)

                    quality_check = QualityCheck.search([
                        ('picking_id', '=', self.id),
                        ('product_id', '=', product.id),
                        ('point_id', '=', point_id),
                    ], limit=1)

                    if quality_check:
                        quality_check.write({'measure': min_value})
                        # quality_check.do_measure()

            # Assign lot names for this product
            assign_lot_names(self.id, product.id)
