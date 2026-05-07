from odoo import api, fields, models


class QualityCheckSample(models.Model):
    _name = 'cus.quality.check.sample'

    picking_id = fields.Many2one(
        'stock.picking',
        string='Receipt',
        required=True,
        ondelete='cascade',
        index=True,
        help='Stock picking / receipt reference'
    )

    product_id = fields.Many2one(
        'product.product',
        string='Product',
        required=True,
        ondelete='cascade',
        index=True,
        help='Product being inspected'
    )

    sample_number = fields.Integer(
        string='Sample #',
        required=True,
        help='Sample sequence number (1, 2, 3, ...)'
    )

    name = fields.Char(
        string='Sample Name',
        compute='_compute_name',
        store=True,
        help='Auto-generated name: Receipt - Product - Sample#'
    )

    line_ids = fields.One2many(
        'cus.quality.check.sample.line',
        'sample_id',
        string='Measurement Lines',
        help='Individual measurement values for each parameter'
    )

    image_ids = fields.One2many(
        'ir.attachment',
        'res_id',
        domain=[('res_model', '=', 'cus.quality.check.sample')],
        string='Photos',
        help='Photo documentation for this specific sample'
    )

    notes = fields.Text(
        string='Notes',
        help='Notes specific to this sample. '
             'If qc_reject_reason_id is NULL: measurement notes. '
             'If qc_reject_reason_id is NOT NULL: rejection notes.'
    )
    qc_reject_reason_id = fields.Many2one(
        'cus.quality.reject.reason',
        string='Rejection Reason',
        ondelete='restrict',
        help='If set, this sample represents a rejection record for the '
             'product. If NULL, this is a measurement sample.'
    )

    qty_rejected = fields.Float(
        string='Quantity Rejected',
        digits='Product Unit of Measure',
        help='Quantity of rejected product. Only filled if '
             'qc_reject_reason_id is set. NULL for measurement samples.'
    )

    # Amendment Tracking
    sample_status = fields.Selection([
        ('active', 'Active'),
        ('amended', 'Amended')
    ], string='Sample Status', default='active', required=True, index=True,
       help='Active = current version, Amended = superseded by newer data')

    amendment_reason = fields.Text(
        string='Amendment Reason',
        help='Reason for amendment/change (filled when sample_status=amended)'
    )

    version = fields.Integer(
        string='Version',
        default=1,
        required=True,
        index=True,
        help='Version number (1, 2, 3...). Set explicitly by controller.'
    )

    qc_status = fields.Selection([
        ('pass', 'Passed'),
        ('fail', 'Failed'),
    ], string='QC Status', compute='_compute_qc_status', store=True,
       help='Pass/Fail status based on measurement values vs norm range')

    _sql_constraints = [
        ('picking_product_sample_status_uniq',
         'unique(picking_id, product_id, sample_number, sample_status, version)',
         'Sample number must be unique per status per product per receipt!')
    ]

    @api.depends('picking_id', 'product_id', 'sample_number')
    def _compute_name(self):
        for record in self:
            if record.picking_id and record.product_id:
                record.name = (
                    f"{record.picking_id.name} - {record.product_id.name} - "
                    f"{record.sample_number}"
                )
            else:
                record.name = f"Sample #{record.sample_number}"

    @api.depends('line_ids.value_ids.is_within_tolerance', 'qc_reject_reason_id')
    def _compute_qc_status(self):
        """
        Compute QC status based on all measurement lines. If any value in any line fails
        (is_within_tolerance=False), the whole sample fails.
        """
        for record in self:
            if record.qc_reject_reason_id:
                record.qc_status = False
                continue

            has_fail = False

            for line in record.line_ids:
                for value_rec in line.value_ids:
                    if not value_rec.is_within_tolerance:
                        has_fail = True
                        break

                if has_fail:
                    break

            record.qc_status = 'fail' if has_fail else 'pass'

    def action_view_photos(self):
        self.ensure_one()
        return {
            'name': 'QC Photos',
            'type': 'ir.actions.act_window',
            'res_model': 'ir.attachment',
            'view_mode': 'kanban,list,form',
            'domain': [('id', 'in', self.image_ids.ids)],
            'context': {
                'default_res_model': self._name,
                'default_res_id': self.id
            }
        }
