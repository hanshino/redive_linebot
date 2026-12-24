const EquipmentService = require("../../service/EquipmentService");

exports.getAllEquipment = async (req, res) => {
  const equipment = await EquipmentService.all({
    sort: [{ column: "created_at", order: "desc" }],
  });
  res.json(equipment);
};

exports.getEquipmentById = async (req, res) => {
  const equipment = await EquipmentService.find(req.params.id);
  res.json(equipment);
};

exports.storeEquipment = async (req, res) => {
  try {
    await EquipmentService.create(req.body);
    res.json({});
  } catch (e) {
    res.status(400).json({ message: e.message });
  }
};

exports.updateEquipment = async (req, res) => {
  await EquipmentService.update(req.params.id, req.body);
  res.json({});
};

exports.deleteEquipment = async (req, res) => {
  await EquipmentService.destroy(req.params.id);
  res.json({});
};
