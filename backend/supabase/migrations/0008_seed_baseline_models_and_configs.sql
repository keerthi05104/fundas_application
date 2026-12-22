-- 0008_seed_baseline_models_and_configs.sql
-- Seed verified baseline model metadata (from github.com/keerthi05104/Retinal-Disease-Detection-Model),
-- optional RETFound comparison candidate slot, and AI provider configurations (RAG disabled by default).

INSERT INTO public.ai_models (
    model_key,
    display_name,
    architecture,
    framework,
    source_repository,
    task_type,
    supports_dr,
    supports_glaucoma,
    dr_num_classes,
    is_foundation_candidate,
    is_active,
    description
)
VALUES
    (
        'retinal-multitask-efficientnet-b0',
        'Retinal Multi-Task Model (EfficientNet-B0 Baseline)',
        'RetinalMultiTaskModel(efficientnet_b0)',
        'pytorch',
        'https://github.com/keerthi05104/Retinal-Disease-Detection-Model',
        'multi_task_dr_glaucoma',
        TRUE,
        TRUE,
        5,
        FALSE,
        TRUE,
        'Existing multi-task PyTorch model supporting simultaneous 5-class Diabetic Retinopathy grading (0-4) and binary Glaucoma classification.'
    ),
    (
        'retfound-foundation-candidate',
        'RETFound Foundation Model (Optional Research Candidate)',
        'RETFound_MAE_ViT_Large',
        'pytorch',
        NULL,
        'foundation_candidate',
        TRUE,
        TRUE,
        5,
        TRUE,
        FALSE,
        'Optional foundation model comparison candidate (Gap 8). Registered inactive; requires separate validated fine-tuning and evaluation before activation.'
    )
ON CONFLICT (model_key) DO NOTHING;

INSERT INTO public.model_versions (
    model_id,
    version_tag,
    git_ref,
    backbone_name,
    input_size,
    dropout_rate,
    training_config,
    supported_outputs,
    calibration_metadata,
    status,
    is_default
)
SELECT
    m.id,
    'main-efficientnet_b0-288',
    'main',
    'efficientnet_b0',
    288,
    0.300,
    jsonb_build_object(
        'preprocessing', 'crop_fundus_square + ImageNet normalize',
        'dr_loss', 'weighted_cross_entropy_label_smoothing_0.03',
        'glaucoma_loss', 'bce_with_logits_sqrt_pos_weight'
    ),
    jsonb_build_object(
        'diabetic_retinopathy', jsonb_build_object('classes', 5, 'labels', jsonb_build_array('No DR (0)', 'Mild (1)', 'Moderate (2)', 'Severe (3)', 'Proliferative DR (4)')),
        'glaucoma', jsonb_build_object('type', 'binary_logit_sigmoid', 'default_threshold', 0.5)
    ),
    jsonb_build_object('calibrated', FALSE, 'note', 'Raw softmax/sigmoid probabilities; not clinically calibrated.'),
    'active',
    TRUE
FROM public.ai_models m
WHERE m.model_key = 'retinal-multitask-efficientnet-b0'
ON CONFLICT (model_id, version_tag) DO NOTHING;

INSERT INTO public.ai_provider_configurations (
    provider_key,
    provider_type,
    provider_name,
    model_name,
    endpoint_env_var,
    is_enabled,
    config_metadata
)
VALUES
    (
        'retinal-python-inference',
        'retinal_model',
        'python-pytorch-fastapi',
        'RetinalMultiTaskModel',
        'RETINAL_MODEL_API_URL',
        TRUE,
        jsonb_build_object('source_repo', 'https://github.com/keerthi05104/Retinal-Disease-Detection-Model')
    ),
    (
        'qwen-llm',
        'llm',
        'ollama-or-openai-compatible',
        'Qwen2.5-3B-Instruct',
        'LLM_BASE_URL',
        TRUE,
        jsonb_build_object('explanation_only', TRUE, 'never_overrides_prediction', TRUE)
    ),
    (
        'retina-rag',
        'rag',
        'RetinaRAG',
        NULL,
        'RAG_API_URL',
        FALSE,
        jsonb_build_object('disabled_by_default', TRUE, 'note', 'External RetinaRAG service not configured yet.')
    )
ON CONFLICT (provider_key) DO NOTHING;
