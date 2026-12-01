.PHONY: setup dev test e2e smoke-live routing-setup

setup:
	python -m pip install -r backend/requirements.txt
	cd frontend && npm install
	python -m alembic upgrade head
	python -m ml.run_pipeline

dev:
	python scripts/dev.py

test:
	python -m pytest backend/tests -v
	cd frontend && npm test

e2e:
	python scripts/run_e2e.py

smoke-live:
	python scripts/smoke_live.py

routing-setup:
	python scripts/routing_setup.py --region $(REGION)
