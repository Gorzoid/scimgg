// @vitest-environment node

import { TECHS } from '../../catalog';
import { displacedContract } from '../displacedContract';

displacedContract(TECHS.filter((lesson) => lesson.id === 'olm-mage-3-0-splash'));
