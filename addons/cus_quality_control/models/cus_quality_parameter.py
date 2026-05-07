from odoo import fields, models


class QualityParameter(models.Model):
    _name = 'cus.quality.parameter'
    _description = 'Master data for allowed UOMs per QC parameter'

    name = fields.Char(
        string='Parameter Name',
        required=True,
        help='Parameter name (e.g., Thickness, Width, Weight)'
    )

    uom_ids = fields.Many2many(
        'uom.uom',
        'cus_quality_parameter_uom_rel',
        'parameter_id',
        'uom_id',
        string='Allowed UOMs',
        help='Allowed UOMs for this parameter'
    )

    default_uom_id = fields.Many2one('uom.uom', string='Default UOM')

    _sql_constraints = [
        ('name_unique', 'unique(name)', 'Parameter name must be unique!')
    ]

    def get_allowed_uoms(self):
        """Get list of allowed UOMs for dropdown.

        Returns:
            list: [{'id': 1, 'name': 'mm', 'is_default': True}, ...]
        """
        self.ensure_one()

        allowed_uoms = []
        for uom in self.uom_ids:
            allowed_uoms.append({
                'id': uom.id,
                'name': uom.name,
                'is_default': uom.id == self.default_uom_id.id
            })
        return allowed_uoms
